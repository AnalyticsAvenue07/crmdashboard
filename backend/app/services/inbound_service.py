"""
Inbound communication service — processes incoming email replies and WhatsApp
messages, associates them with the correct CRM lead, and stores them as
INBOUND CommunicationLog entries.

Design principles:
  - Never attaches a message to the wrong lead.
  - Never creates duplicates (idempotency via provider_message_id).
  - Handles unknown / ambiguous senders safely.
  - One bad message never prevents processing of subsequent messages.
  - No credentials or raw PII in log output.
"""
import hashlib
import logging
import re
from datetime import datetime, timezone
from typing import Optional, Tuple, List

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.timezone import get_utc_now
from app.models.communication_log import CommunicationLog
from app.models.lead import Lead

logger = logging.getLogger("telecrm_analytics.inbound_service")


# ─────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ─────────────────────────────────────────────────────────────────────────────

def _hash_contact(value: str) -> str:
    """One-way hash of an address / phone for safe logging."""
    return hashlib.sha256(value.encode()).hexdigest()[:10]


def _inbound_idempotency_key(channel: str, provider_message_id: str) -> str:
    """
    Build a deterministic idempotency key for an inbound message so that
    reprocessing the same message ID is a no-op.
    """
    raw = f"inbound_{channel}_{provider_message_id}"
    return hashlib.sha256(raw.encode()).hexdigest()[:64]


def _record_exists(db: Session, idempotency_key: str) -> bool:
    return (
        db.query(CommunicationLog)
        .filter(CommunicationLog.idempotency_key == idempotency_key)
        .first()
    ) is not None


def _create_inbound_log(
    db: Session,
    *,
    lead_id: int,
    channel: str,
    sender: str,
    recipient: str,
    subject: Optional[str],
    body: Optional[str],
    provider_message_id: str,
    in_reply_to_message_id: Optional[str],
    message_type: str,
    received_at: Optional[datetime],
    metadata: Optional[dict],
    idempotency_key: str,
) -> Optional[CommunicationLog]:
    """
    Persist an inbound message.  Returns None if the record already exists
    (idempotency — safe to call multiple times).
    """
    log = CommunicationLog(
        lead_id=lead_id,
        channel=channel,
        direction="INBOUND",
        recipient=recipient,
        sender=sender,
        subject=subject,
        body=body,
        provider_message_id=provider_message_id,
        in_reply_to_message_id=in_reply_to_message_id,
        message_type=message_type,
        status="RECEIVED",
        received_at=received_at or get_utc_now(),
        requested_at=received_at or get_utc_now(),
        idempotency_key=idempotency_key,
        message_metadata=metadata,
    )
    db.add(log)
    try:
        db.commit()
        db.refresh(log)
        logger.info(
            "INBOUND_STORED | channel=%s | lead_id=%d | log_id=%d",
            channel, lead_id, log.id,
        )
        return log
    except IntegrityError:
        db.rollback()
        logger.info("INBOUND_DUPLICATE_SKIPPED | channel=%s | key=%s", channel, idempotency_key)
        return None


# ─────────────────────────────────────────────────────────────────────────────
# Email inbound processing
# ─────────────────────────────────────────────────────────────────────────────

def _find_lead_by_email(db: Session, email_address: str) -> Optional[Lead]:
    """Find a lead whose email address matches. Returns None if not found or ambiguous."""
    if not email_address:
        return None
    leads = (
        db.query(Lead)
        .filter(Lead.email.ilike(email_address.strip()))
        .all()
    )
    if len(leads) == 1:
        return leads[0]
    if len(leads) > 1:
        logger.warning(
            "EMAIL_AMBIGUOUS_SENDER | sender_hash=%s | count=%d — skipping inbound",
            _hash_contact(email_address), len(leads),
        )
        return None
    return None


def _find_lead_by_outgoing_message_id(db: Session, message_id: str) -> Optional[Lead]:
    """
    Look up a lead via the Message-ID of an outgoing email we previously sent.
    The outgoing email's Message-ID is stored as provider_message_id on the
    OUTBOUND CommunicationLog.
    """
    if not message_id:
        return None
    log = (
        db.query(CommunicationLog)
        .filter(
            CommunicationLog.provider_message_id == message_id.strip(),
            CommunicationLog.channel == "email",
            CommunicationLog.direction == "OUTBOUND",
        )
        .order_by(CommunicationLog.requested_at.desc())
        .first()
    )
    if log:
        lead = db.query(Lead).filter(Lead.id == log.lead_id).first()
        if lead:
            logger.debug(
                "EMAIL_LEAD_MATCHED_BY_THREAD | lead_id=%d | msg_id_hash=%s",
                lead.id, _hash_contact(message_id),
            )
        return lead
    return None


def process_inbound_email(db: Session, parsed: dict) -> Optional[CommunicationLog]:
    """
    Process one parsed inbound email.

    Lead matching priority:
      1. In-Reply-To header → match against our outgoing Message-IDs.
      2. References headers  → same lookup for each reference.
      3. Sender email address → match against lead.email (exact, case-insensitive).

    ``parsed`` dict keys (from imap_service._parse_message):
      from_address, to_address, subject, body, message_id,
      in_reply_to, references, parent_message_id, received_at
    """
    sender = (parsed.get("from_address") or "").strip().lower()
    recipient = (parsed.get("to_address") or "").strip().lower()
    subject = (parsed.get("subject") or "").strip()
    body = (parsed.get("body") or "").strip()
    message_id = (parsed.get("message_id") or "").strip()
    in_reply_to = (parsed.get("in_reply_to") or "").strip()
    references: List[str] = parsed.get("references") or []
    received_at: Optional[datetime] = parsed.get("received_at")

    if not message_id:
        logger.warning("IMAP_NO_MESSAGE_ID — cannot dedup, skipping")
        return None

    idempotency_key = _inbound_idempotency_key("email", message_id)
    if _record_exists(db, idempotency_key):
        logger.debug("EMAIL_INBOUND_ALREADY_PROCESSED | key=%s", idempotency_key)
        return None

    # ── Lead matching ──────────────────────────────────────────────────────
    lead: Optional[Lead] = None

    # Strategy 1: In-Reply-To
    if in_reply_to and not lead:
        lead = _find_lead_by_outgoing_message_id(db, in_reply_to)

    # Strategy 2: References (newest first)
    if not lead:
        for ref_id in reversed(references):
            lead = _find_lead_by_outgoing_message_id(db, ref_id)
            if lead:
                break

    # Strategy 3: Sender email → lead.email
    if not lead and sender:
        lead = _find_lead_by_email(db, sender)

    if not lead:
        logger.warning(
            "EMAIL_INBOUND_NO_LEAD | sender_hash=%s — message not stored",
            _hash_contact(sender),
        )
        return None

    return _create_inbound_log(
        db=db,
        lead_id=lead.id,
        channel="email",
        sender=sender,
        recipient=recipient,
        subject=subject,
        body=body,
        provider_message_id=message_id,
        in_reply_to_message_id=in_reply_to or None,
        message_type="text",
        received_at=received_at,
        metadata={
            "references": references,
        },
        idempotency_key=idempotency_key,
    )


# ─────────────────────────────────────────────────────────────────────────────
# WhatsApp inbound processing
# ─────────────────────────────────────────────────────────────────────────────

def _normalize_phone_for_lookup(raw: str) -> Optional[str]:
    """
    Normalize a JID or phone number to E.164 for lead lookup.
    Strips @s.whatsapp.net suffix if present.
    Returns None if the result is clearly not a valid phone number.
    """
    if not raw:
        return None

    # Strip JID suffix
    jid_stripped = raw.split("@")[0] if "@" in raw else raw

    # Strip any non-digit chars except leading +
    digits = re.sub(r"[^\d+]", "", jid_stripped.strip())

    # Already E.164
    if re.match(r"^\+\d{7,15}$", digits):
        return digits

    # Starts with 00 → convert to +
    if re.match(r"^00\d{7,13}$", digits):
        return "+" + digits[2:]

    # 10-digit Indian mobile
    if re.match(r"^[6-9]\d{9}$", digits):
        return "+91" + digits

    # 12-digit Indian (91XXXXXXXXXX without +)
    if re.match(r"^91[6-9]\d{9}$", digits):
        return "+" + digits

    # Full international without +: 7-15 digits
    if re.match(r"^\d{7,15}$", digits):
        return "+" + digits

    return None


def _find_lead_by_phone(db: Session, normalized_phone: str) -> Optional[Lead]:
    """
    Find a lead by phone number. Tries exact match first, then suffix match
    to handle stored numbers in different formats (e.g. with/without country code).
    Returns None if not found or ambiguous (multiple leads with same number).
    """
    if not normalized_phone:
        return None

    # Exact match
    leads = db.query(Lead).filter(Lead.phone == normalized_phone).all()
    if len(leads) == 1:
        return leads[0]
    if len(leads) > 1:
        logger.warning(
            "WHATSAPP_PHONE_AMBIGUOUS | phone_hash=%s | count=%d — skipping",
            _hash_contact(normalized_phone), len(leads),
        )
        return None

    # Try stripping country code for stored numbers like "9876543210"
    digits_only = re.sub(r"[^\d]", "", normalized_phone)
    # Last 10 digits (for Indian numbers)
    last_10 = digits_only[-10:] if len(digits_only) >= 10 else None
    if last_10:
        leads_fallback = db.query(Lead).filter(Lead.phone.endswith(last_10)).all()
        if len(leads_fallback) == 1:
            return leads_fallback[0]
        if len(leads_fallback) > 1:
            logger.warning(
                "WHATSAPP_PHONE_SUFFIX_AMBIGUOUS | count=%d — skipping",
                len(leads_fallback),
            )

    return None


def process_inbound_whatsapp(db: Session, payload: dict) -> Optional[CommunicationLog]:
    """
    Process one inbound WhatsApp message forwarded from the bridge.

    Expected payload keys:
      messageId   — Baileys message key ID (string)
      from        — sender JID (e.g. "919876543210@s.whatsapp.net")
      to          — recipient JID (our connected account)
      body        — text body of the message
      timestamp   — Unix timestamp (seconds, int)
      messageType — "text", "image", "document", etc.
      fromMe      — bool (must be False for inbound)
      isGroup     — bool (must be False for 1-to-1)
      mediaCaption — optional caption for media messages
      metadata    — optional dict with any extra bridge data
    """
    message_id: str = (payload.get("messageId") or "").strip()
    sender_jid: str = (payload.get("from") or "").strip()
    to_jid: str = (payload.get("to") or "").strip()
    body: str = (payload.get("body") or payload.get("mediaCaption") or "").strip()
    ts_raw = payload.get("timestamp")
    message_type: str = (payload.get("messageType") or "text").strip()
    from_me: bool = bool(payload.get("fromMe", False))
    is_group: bool = bool(payload.get("isGroup", False))
    extra_meta: dict = payload.get("metadata") or {}

    # ── Safety guards ──────────────────────────────────────────────────────
    if from_me:
        logger.debug("WA_INBOUND_SKIP_OWN | fromMe=true")
        return None

    if is_group or "@g.us" in sender_jid:
        logger.debug("WA_INBOUND_SKIP_GROUP | jid=%s", sender_jid[:4] + "...")
        return None

    if not message_id:
        logger.warning("WA_INBOUND_NO_MESSAGE_ID — cannot dedup, skipping")
        return None

    idempotency_key = _inbound_idempotency_key("whatsapp", message_id)
    if _record_exists(db, idempotency_key):
        logger.debug("WA_INBOUND_DUPLICATE | key=%s", idempotency_key)
        return None

    # ── Phone normalization ────────────────────────────────────────────────
    normalized_phone = _normalize_phone_for_lookup(sender_jid)
    if not normalized_phone:
        logger.warning(
            "WA_INBOUND_INVALID_JID | jid_hash=%s — cannot normalize",
            _hash_contact(sender_jid),
        )
        return None

    # ── Lead lookup ────────────────────────────────────────────────────────
    lead = _find_lead_by_phone(db, normalized_phone)
    if not lead:
        logger.warning(
            "WA_INBOUND_NO_LEAD | phone_hash=%s — message not stored",
            _hash_contact(normalized_phone),
        )
        return None

    # ── Timestamp ──────────────────────────────────────────────────────────
    received_at: Optional[datetime] = None
    if ts_raw is not None:
        try:
            received_at = datetime.fromtimestamp(int(ts_raw), tz=timezone.utc)
        except (ValueError, TypeError, OSError):
            received_at = get_utc_now()
    else:
        received_at = get_utc_now()

    # For media-only messages with no caption, store a placeholder body
    if not body:
        body = f"[{message_type.upper()} message — media not retrieved]"

    return _create_inbound_log(
        db=db,
        lead_id=lead.id,
        channel="whatsapp",
        sender=normalized_phone,
        recipient=to_jid,
        subject=None,
        body=body,
        provider_message_id=message_id,
        in_reply_to_message_id=None,
        message_type=message_type,
        received_at=received_at,
        metadata={
            "sender_jid": sender_jid,
            "to_jid": to_jid,
            **extra_meta,
        },
        idempotency_key=idempotency_key,
    )
