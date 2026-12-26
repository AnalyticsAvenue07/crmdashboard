"""
Communication routes — email and WhatsApp messaging for individual leads.
All endpoints are scoped to a specific lead_id.
"""
import logging
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_admin_or_super_admin
from app.models.lead import Lead
from app.schemas.communication import (
    SendEmailRequest,
    SendEmailResponse,
    SendWhatsAppRequest,
    SendWhatsAppResponse,
    CommunicationHistoryResponse,
    CommunicationLogItem,
    TemplatesResponse,
)
from app.services.communication_service import (
    send_lead_email,
    send_lead_whatsapp,
    retry_lead_whatsapp,
    get_communication_history,
    get_templates,
)
from app.services.email_service import check_smtp_connectivity
from app.services.whatsapp_service import check_bridge_connectivity

logger = logging.getLogger("telecrm_analytics.routes_communicate")

router = APIRouter(
    prefix="/leads",
    tags=["Communications"],
    dependencies=[Depends(require_admin_or_super_admin)],
)


# ─────────────────────────────────────────────────────────────────────────────
# Helper
# ─────────────────────────────────────────────────────────────────────────────

def _get_lead_or_404(db: Session, lead_id: int) -> Lead:
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail=f"Lead {lead_id} not found.")
    return lead


# ─────────────────────────────────────────────────────────────────────────────
# Templates
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/communicate/templates", response_model=TemplatesResponse, tags=["Communications"])
def list_templates():
    """Return available email and WhatsApp message templates."""
    email_tpls, wa_tpls = get_templates()
    return TemplatesResponse(email_templates=email_tpls, whatsapp_templates=wa_tpls)


# ─────────────────────────────────────────────────────────────────────────────
# Email
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/{lead_id}/communicate/email", response_model=SendEmailResponse)
def send_email_to_lead(
    lead_id: int,
    request: SendEmailRequest,
    db: Session = Depends(get_db),
):
    """
    Send an email to the specified lead.
    Recipient is resolved from the database — not blindly trusted from the browser.
    """
    lead = _get_lead_or_404(db, lead_id)

    success, log, message = send_lead_email(
        db=db,
        lead=lead,
        subject=request.subject,
        body=request.body,
        idempotency_key=request.idempotency_key,
        template_id=request.template_id,
        override_recipient=request.override_recipient,
    )

    if not success and log is None:
        # Pre-flight failure (missing email, config error, etc.)
        raise HTTPException(status_code=422, detail=message)

    status_code = 200 if success else 500
    http_status = "sent" if success else "failed"

    if not success:
        raise HTTPException(status_code=500, detail=message)

    return SendEmailResponse(
        status=http_status,
        log_id=log.id,
        recipient=log.recipient,
        provider_message_id=log.provider_message_id,
        message=message,
    )


# ─────────────────────────────────────────────────────────────────────────────
# WhatsApp
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/{lead_id}/communicate/whatsapp", response_model=SendWhatsAppResponse)
def send_whatsapp_to_lead(
    lead_id: int,
    request: SendWhatsAppRequest,
    db: Session = Depends(get_db),
):
    """
    Send a WhatsApp message to the specified lead via the configured bridge.
    Phone is resolved from the database — not blindly trusted from the browser.
    """
    lead = _get_lead_or_404(db, lead_id)

    success, log, message = send_lead_whatsapp(
        db=db,
        lead=lead,
        body=request.body,
        idempotency_key=request.idempotency_key,
        template_id=request.template_id,
        override_phone=request.override_phone,
    )

    if not success and log is None:
        raise HTTPException(status_code=422, detail=message)

    if not success:
        # Distinguish UNKNOWN (timeout) from duplicate-prevented FAILED/PENDING and send failure
        status_str = log.status if log else "FAILED"
        if status_str == "UNKNOWN":
            # Return 202 for uncertain outcomes — bridge may have accepted it
            return SendWhatsAppResponse(
                status="unknown",
                log_id=log.id,
                recipient=log.recipient,
                provider_message_id=log.provider_message_id,
                message=message,
            )
        if "already submitted" in message.lower():
            raise HTTPException(status_code=409, detail=message)
        raise HTTPException(status_code=500, detail=message)

    return SendWhatsAppResponse(
        status="sent",
        log_id=log.id,
        recipient=log.recipient,
        provider_message_id=log.provider_message_id,
        message=message,
    )


@router.post("/{lead_id}/communicate/whatsapp/{log_id}/retry", response_model=SendWhatsAppResponse)
def retry_whatsapp_for_lead(
    lead_id: int,
    log_id: int,
    db: Session = Depends(get_db),
):
    """
    Explicitly retry a definitively FAILED outbound WhatsApp message.
    Preserves duplicate-send protection by rejecting SENT, DELIVERED, PENDING, and UNKNOWN logs.
    """
    lead = _get_lead_or_404(db, lead_id)
    success, log, message, outcome = retry_lead_whatsapp(db=db, lead=lead, log_id=log_id)

    if outcome == "NOT_FOUND":
        raise HTTPException(status_code=404, detail=message)
    if outcome == "CONFLICT":
        raise HTTPException(status_code=409, detail=message)
    if outcome == "INVALID":
        raise HTTPException(status_code=422, detail=message)
    if outcome == "UNKNOWN" and log is not None:
        return SendWhatsAppResponse(
            status="unknown",
            log_id=log.id,
            recipient=log.recipient,
            provider_message_id=log.provider_message_id,
            message=message,
        )
    if not success or log is None:
        raise HTTPException(status_code=502, detail=message)

    return SendWhatsAppResponse(
        status="sent",
        log_id=log.id,
        recipient=log.recipient,
        provider_message_id=log.provider_message_id,
        message=message,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Communication History
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/{lead_id}/communicate", response_model=CommunicationHistoryResponse)
def get_lead_communication_history(
    lead_id: int,
    channel: Optional[str] = Query(None, description="Filter by channel: 'email' or 'whatsapp'"),
    direction: Optional[str] = Query(None, description="Filter by direction: 'OUTBOUND' or 'INBOUND'"),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Return communication history for a specific lead in chronological order (oldest first)."""
    _get_lead_or_404(db, lead_id)
    logs = get_communication_history(db, lead_id, channel=channel, direction=direction, limit=limit)
    return CommunicationHistoryResponse(
        lead_id=lead_id,
        total=len(logs),
        items=[CommunicationLogItem.model_validate(log) for log in logs],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Health / Connectivity checks
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/communicate/health", tags=["Communications"])
def communication_health():
    """Check SMTP and WhatsApp Bridge connectivity (does not send real messages)."""
    smtp_ok, smtp_detail = check_smtp_connectivity()
    wa_ok, wa_detail = check_bridge_connectivity()

    return {
        "email": {
            "configured": smtp_ok or smtp_detail.startswith("SMTP connection"),
            "connected": smtp_ok,
            "detail": smtp_detail if smtp_ok else "SMTP check failed (see server logs)",
        },
        "whatsapp": {
            "configured": wa_ok or wa_detail.startswith("Bridge health check"),
            "connected": wa_ok,
            "detail": wa_detail if wa_ok else "Bridge check failed (see server logs)",
        },
    }
