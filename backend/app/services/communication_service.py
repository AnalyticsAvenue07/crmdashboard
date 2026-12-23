"""
Communication service — message templates, placeholder resolution, and
orchestration of email / WhatsApp delivery with history recording.
"""
import hashlib
import logging
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.timezone import get_utc_now
from app.models.communication_log import CommunicationLog
from app.models.lead import Lead
from app.schemas.communication import TemplateItem
from app.services.email_service import send_email
from app.services.whatsapp_service import send_whatsapp, normalize_phone

logger = logging.getLogger("telecrm_analytics.communication_service")


# ─────────────────────────────────────────────────────────────────────────────
# Built-in templates
# ─────────────────────────────────────────────────────────────────────────────

EMAIL_TEMPLATES: List[TemplateItem] = [
    TemplateItem(
        id="email_introduction",
        name="Introduction",
        subject="Welcome, {{name}}! — Your GenAI & Data Analytics Journey Begins",
        body=(
            "Hi {{name}},\n\n"
            "Thank you for your interest in our GenAI + Data Analytics programme.\n\n"
            "Your current status with us is: {{status}}\n"
            "Your dedicated consultant is: {{assignee}}\n\n"
            "We'd love to schedule a quick 20-minute presentation to walk you through the course. "
            "Please reply to this email or call us at your convenience.\n\n"
            "Best regards,\n"
            "The Admissions Team"
        ),
        channel="email",
    ),
    TemplateItem(
        id="email_followup",
        name="Follow-up",
        subject="Following up — {{name}}",
        body=(
            "Hi {{name}},\n\n"
            "We noticed we haven't been able to connect recently. "
            "We'd love to share more about the GenAI + Data Analytics programme.\n\n"
            "Your current status: {{status}}\n\n"
            "If you have any questions, please don't hesitate to reach out.\n\n"
            "Best regards,\n"
            "The Admissions Team"
        ),
        channel="email",
    ),
    TemplateItem(
        id="email_presentation_invite",
        name="Presentation Invitation",
        subject="Your presentation slot is ready, {{name}}!",
        body=(
            "Hi {{name}},\n\n"
            "Great news — your presentation slot is confirmed!\n\n"
            "If you'd like to reschedule or have questions, please reply to this email.\n\n"
            "Looking forward to speaking with you.\n\n"
            "Best regards,\n"
            "{{assignee}} — Admissions Team"
        ),
        channel="email",
    ),
    TemplateItem(
        id="email_blank",
        name="Blank (Custom)",
        subject="",
        body="",
        channel="email",
    ),
]

WHATSAPP_TEMPLATES: List[TemplateItem] = [
    TemplateItem(
        id="wa_introduction",
        name="Introduction",
        body=(
            "Hi {{name}} 👋\n\n"
            "Thank you for your interest in our GenAI + Data Analytics programme! "
            "Your current status with us is: *{{status}}*.\n\n"
            "Your consultant {{assignee}} will be reaching out shortly. "
            "Meanwhile, feel free to reply here with any questions! 😊"
        ),
        channel="whatsapp",
    ),
    TemplateItem(
        id="wa_followup",
        name="Follow-up",
        body=(
            "Hi {{name}} 👋\n\n"
            "We tried reaching you earlier but couldn't connect. "
            "We'd love to tell you more about our GenAI + Data Analytics programme.\n\n"
            "Could we schedule a quick call at your convenience? Just reply here! 📞"
        ),
        channel="whatsapp",
    ),
    TemplateItem(
        id="wa_presentation_reminder",
        name="Presentation Reminder",
        body=(
            "Hi {{name}} 👋\n\n"
            "Just a quick reminder about your upcoming presentation session. "
            "We're excited to walk you through the programme!\n\n"
            "Feel free to reach out if you need to reschedule. 😊"
        ),
        channel="whatsapp",
    ),
    TemplateItem(
        id="wa_blank",
        name="Blank (Custom)",
        body="",
        channel="whatsapp",
    ),
]


# ─────────────────────────────────────────────────────────────────────────────
# Placeholder resolution
# ─────────────────────────────────────────────────────────────────────────────

SUPPORTED_PLACEHOLDERS = {"name", "email", "phone", "status", "assignee"}
_PLACEHOLDER_RE = re.compile(r"\{\{(\w+)\}\}")


def build_lead_context(lead: Lead) -> Dict[str, str]:
    """Build a safe placeholder context from an authoritative Lead record."""
    return {
        "name": lead.name or "",
        "email": lead.email or "",
        "phone": lead.phone or "",
        "status": lead.current_status or "",
        "assignee": lead.assignee_name or lead.assignee or "",
    }


def resolve_placeholders(template: str, context: Dict[str, str]) -> Tuple[str, List[str]]:
    """
    Replace {{placeholder}} tokens with values from context.
    Unsupported placeholders are replaced with [UNKNOWN:key].
    Returns (resolved_text, list_of_unresolved_keys).
    """
    unresolved: List[str] = []

    def replacer(m: re.Match) -> str:
        key = m.group(1)
        if key not in SUPPORTED_PLACEHOLDERS:
            unresolved.append(key)
            return f"[UNKNOWN:{key}]"
        val = context.get(key, "")
        if not val:
            unresolved.append(key)
            return f"[{key.upper()}_UNAVAILABLE]"
        return val

    resolved = _PLACEHOLDER_RE.sub(replacer, template)
    return resolved, unresolved


# ─────────────────────────────────────────────────────────────────────────────
# Database helpers
# ─────────────────────────────────────────────────────────────────────────────

def _get_or_check_duplicate(db: Session, idempotency_key: str) -> Optional[CommunicationLog]:
    """Return existing log entry if idempotency_key already exists."""
    return db.query(CommunicationLog).filter(
        CommunicationLog.idempotency_key == idempotency_key
    ).first()


def _create_pending_log(
    db: Session,
    lead_id: int,
    channel: str,
    recipient: str,
    subject: Optional[str],
    body: str,
    template_id: Optional[str],
    idempotency_key: str,
) -> CommunicationLog:
    log = CommunicationLog(
        lead_id=lead_id,
        channel=channel,
        direction="OUTBOUND",
        recipient=recipient,
        subject=subject,
        body=body,
        template_id=template_id,
        idempotency_key=idempotency_key,
        status="PENDING",
        requested_at=get_utc_now(),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def _update_log(
    db: Session,
    log: CommunicationLog,
    status: str,
    provider_message_id: Optional[str] = None,
    failure_reason: Optional[str] = None,
    sent_at: Optional[datetime] = None,
) -> None:
    log.status = status
    if provider_message_id is not None:
        log.provider_message_id = provider_message_id
    if failure_reason is not None:
        log.failure_reason = failure_reason[:500] if failure_reason else None
    if sent_at is not None:
        log.sent_at = sent_at
    log.updated_at = get_utc_now()
    db.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Email orchestration
# ─────────────────────────────────────────────────────────────────────────────

def send_lead_email(
    db: Session,
    lead: Lead,
    subject: str,
    body: str,
    idempotency_key: str,
    template_id: Optional[str] = None,
    override_recipient: Optional[str] = None,
) -> Tuple[bool, Optional[CommunicationLog], str]:
    """
    Full email send pipeline:
    1. Resolve recipient from DB (override recorded explicitly).
    2. Resolve placeholders using authoritative lead data.
    3. Check idempotency.
    4. Create PENDING log.
    5. Send via SMTP.
    6. Update log to SENT or FAILED.

    Returns (success, log, human_message).
    """
    # 1. Resolve recipient
    if override_recipient:
        recipient = override_recipient
        logger.info("EMAIL_RECIPIENT_OVERRIDE | lead_id=%d | override=%s", lead.id, recipient)
    else:
        recipient = lead.email or ""

    if not recipient or not recipient.strip():
        return False, None, "This lead does not have an email address on record."

    # 2. Resolve placeholders
    context = build_lead_context(lead)
    resolved_subject, _ = resolve_placeholders(subject, context)
    resolved_body, _ = resolve_placeholders(body, context)

    # 3. Idempotency check
    existing = _get_or_check_duplicate(db, idempotency_key)
    if existing:
        logger.info("EMAIL_DUPLICATE_PREVENTED | key=%s | log_id=%d", idempotency_key, existing.id)
        return existing.status == "SENT", existing, (
            f"This message was already submitted (log #{existing.id}, status: {existing.status})."
        )

    # 4. Create PENDING log
    log = _create_pending_log(
        db, lead.id, "email", recipient, resolved_subject, resolved_body, template_id, idempotency_key
    )

    # 5. Send
    success, msg_id, err = send_email(recipient, resolved_subject, resolved_body)

    # 6. Update log
    if success:
        _update_log(db, log, "SENT", provider_message_id=msg_id, sent_at=get_utc_now())
        return True, log, f"Email sent successfully to {recipient}."
    else:
        _update_log(db, log, "FAILED", failure_reason=err)
        return False, log, err or "Email delivery failed."


# ─────────────────────────────────────────────────────────────────────────────
# WhatsApp orchestration
# ─────────────────────────────────────────────────────────────────────────────

def send_lead_whatsapp(
    db: Session,
    lead: Lead,
    body: str,
    idempotency_key: str,
    template_id: Optional[str] = None,
    override_phone: Optional[str] = None,
) -> Tuple[bool, Optional[CommunicationLog], str]:
    """
    Full WhatsApp send pipeline:
    1. Resolve phone from DB or validated override.
    2. Normalize to E.164.
    3. Resolve placeholders using authoritative lead data.
    4. Check idempotency.
    5. Create PENDING log.
    6. Send via bridge.
    7. Update log.

    Returns (success, log, human_message).
    """
    # 1. Resolve raw phone
    raw_phone = override_phone or lead.phone or ""
    if not raw_phone or not raw_phone.strip():
        return False, None, "This lead does not have a phone number on record."

    # 2. Normalize
    phone, phone_err = normalize_phone(raw_phone)
    if not phone:
        return False, None, phone_err or "Invalid phone number."

    # 3. Resolve placeholders
    context = build_lead_context(lead)
    resolved_body, _ = resolve_placeholders(body, context)

    # 4. Idempotency check
    existing = _get_or_check_duplicate(db, idempotency_key)
    if existing:
        logger.info("WHATSAPP_DUPLICATE_PREVENTED | key=%s | log_id=%d | status=%s", idempotency_key, existing.id, existing.status)
        if existing.status in ("SENT", "DELIVERED"):
            return True, existing, (
                f"This message was already submitted (log #{existing.id}, status: {existing.status})."
            )
        if existing.status == "FAILED":
            return False, existing, (
                f"This message was already submitted (log #{existing.id}, status: FAILED). "
                "Use the Retry action on the failed log entry to resend."
            )
        return False, existing, (
            f"This message was already submitted (log #{existing.id}, status: {existing.status})."
        )

    # 5. Create PENDING log
    log = _create_pending_log(
        db, lead.id, "whatsapp", phone, None, resolved_body, template_id, idempotency_key
    )

    # 6. Send
    success, msg_id, err, final_status = send_whatsapp(phone, resolved_body)

    # 7. Update log — note UNKNOWN status for timeouts
    _update_log(
        db,
        log,
        status=final_status,
        provider_message_id=msg_id,
        failure_reason=err if not success else None,
        sent_at=get_utc_now() if final_status == "SENT" else None,
    )

    if final_status == "SENT":
        return True, log, f"WhatsApp message sent successfully to {phone}."
    elif final_status == "UNKNOWN":
        return False, log, (
            err or "The request to the WhatsApp bridge timed out. "
            "The message status is uncertain — do NOT retry automatically."
        )
    else:
        return False, log, err or "WhatsApp delivery failed."


def retry_lead_whatsapp(
    db: Session,
    lead: Lead,
    log_id: int,
) -> Tuple[bool, Optional[CommunicationLog], str, str]:
    """
    Explicitly retry a definitively FAILED outbound WhatsApp communication log.

    Preserves idempotency and duplicate-send protection:
    - Only entries with status == "FAILED" may be retried.
    - SENT, DELIVERED, PENDING, UNKNOWN, and RECEIVED are rejected with "CONFLICT".
    - Updates the same log row to PENDING before sending so concurrent retries cannot
      double-send, and increments message_metadata["retry_count"].

    Returns (success, log, human_message, outcome) where outcome is one of:
      "SENT" | "FAILED" | "UNKNOWN" | "NOT_FOUND" | "CONFLICT" | "INVALID"
    """
    log = (
        db.query(CommunicationLog)
        .filter(
            CommunicationLog.id == log_id,
            CommunicationLog.lead_id == lead.id,
            CommunicationLog.channel == "whatsapp",
            CommunicationLog.direction == "OUTBOUND",
        )
        .first()
    )
    if not log:
        return False, None, f"WhatsApp communication log #{log_id} not found for this lead.", "NOT_FOUND"

    if log.status != "FAILED":
        logger.info("WHATSAPP_RETRY_REJECTED | log_id=%d | status=%s", log.id, log.status)
        return False, log, (
            f"Only FAILED WhatsApp messages can be retried (log #{log.id} is currently {log.status})."
        ), "CONFLICT"

    phone, phone_err = normalize_phone(log.recipient or "")
    if not phone:
        return False, log, phone_err or "Invalid recipient phone number.", "INVALID"

    body = (log.body or "").strip()
    if not body:
        return False, log, "Cannot retry an empty WhatsApp message.", "INVALID"

    # Transition to PENDING and commit before calling bridge to guard against concurrent retries
    meta = dict(log.message_metadata) if isinstance(log.message_metadata, dict) else {}
    meta["retry_count"] = int(meta.get("retry_count", 0)) + 1
    meta["last_retry_at"] = get_utc_now().isoformat()
    log.message_metadata = meta
    log.status = "PENDING"
    log.failure_reason = None
    log.updated_at = get_utc_now()
    db.commit()
    db.refresh(log)

    logger.info("WHATSAPP_RETRY_STARTED | log_id=%d | attempt=%d", log.id, meta["retry_count"])
    success, msg_id, err, final_status = send_whatsapp(phone, body)

    _update_log(
        db,
        log,
        status=final_status,
        provider_message_id=msg_id,
        failure_reason=err if not success else None,
        sent_at=get_utc_now() if final_status == "SENT" else None,
    )

    if final_status == "SENT":
        return True, log, f"WhatsApp message sent successfully to {phone}.", "SENT"
    elif final_status == "UNKNOWN":
        return False, log, (
            err or "The request to the WhatsApp bridge timed out. "
            "The message status is uncertain — do NOT retry automatically."
        ), "UNKNOWN"
    else:
        return False, log, err or "WhatsApp delivery failed.", "FAILED"


# ─────────────────────────────────────────────────────────────────────────────
# History query
# ─────────────────────────────────────────────────────────────────────────────

def get_communication_history(
    db: Session,
    lead_id: int,
    channel: Optional[str] = None,
    direction: Optional[str] = None,
    limit: int = 50,
) -> List[CommunicationLog]:
    """
    Return communication log entries for a lead.
    Results are ordered chronologically (oldest first) so the UI can display
    a natural conversation thread.
    """
    q = db.query(CommunicationLog).filter(CommunicationLog.lead_id == lead_id)
    if channel:
        q = q.filter(CommunicationLog.channel == channel.lower())
    if direction:
        q = q.filter(CommunicationLog.direction == direction.upper())
    return q.order_by(CommunicationLog.requested_at.asc()).limit(limit).all()


# ─────────────────────────────────────────────────────────────────────────────
# Templates listing
# ─────────────────────────────────────────────────────────────────────────────

def get_templates() -> Tuple[List[TemplateItem], List[TemplateItem]]:
    """Return (email_templates, whatsapp_templates)."""
    return EMAIL_TEMPLATES, WHATSAPP_TEMPLATES
