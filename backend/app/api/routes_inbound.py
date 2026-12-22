"""
Inbound communication routes — receive incoming WhatsApp messages forwarded
from the WhatsApp Bridge via an authenticated webhook.

Security:
  - The endpoint validates the X-Inbound-Secret header against
    INBOUND_WEBHOOK_SECRET (shared secret between bridge and backend).
  - If no secret is configured, the endpoint is disabled (returns 503).
  - This endpoint is NOT exposed through Nginx to the public internet.
    It is Docker-internal only (bridge → backend direct HTTP call).

The endpoint deliberately returns 200 even for "unrecognized sender" cases
so the bridge does not retry endlessly for unknown contacts.
"""
import hmac
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.services.inbound_service import process_inbound_whatsapp

logger = logging.getLogger("telecrm_analytics.routes_inbound")

router = APIRouter(prefix="/communicate/inbound", tags=["Communications – Inbound"])


# ─────────────────────────────────────────────────────────────────────────────
# Auth helper
# ─────────────────────────────────────────────────────────────────────────────

def _verify_inbound_secret(x_inbound_secret: Optional[str] = Header(default=None)) -> None:
    """
    Verify the X-Inbound-Secret header.
    If INBOUND_WEBHOOK_SECRET is not configured, all inbound webhooks are rejected
    to prevent unauthenticated access.
    """
    secret = settings.INBOUND_WEBHOOK_SECRET
    if not secret or not secret.strip():
        raise HTTPException(
            status_code=503,
            detail=(
                "Inbound webhook is not configured on this server. "
                "Set INBOUND_WEBHOOK_SECRET to enable inbound WhatsApp tracking."
            ),
        )
    if not x_inbound_secret or not hmac.compare_digest(x_inbound_secret.strip(), secret.strip()):
        logger.warning("WA_INBOUND_AUTH_FAILED | unauthorized webhook call")
        raise HTTPException(status_code=401, detail="Unauthorized.")


# ─────────────────────────────────────────────────────────────────────────────
# Inbound WhatsApp webhook
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/whatsapp",
    summary="Receive an inbound WhatsApp message from the bridge",
    response_model=Dict[str, Any],
    status_code=200,
)
async def receive_inbound_whatsapp(
    request: Request,
    db: Session = Depends(get_db),
    _auth: None = Depends(_verify_inbound_secret),
):
    """
    Called by the WhatsApp Bridge when a user sends a message to the CRM's
    WhatsApp number.

    Expected JSON body (from the bridge):
    ```json
    {
      "messageId":   "BAILEYS_MSG_ID",
      "from":        "919876543210@s.whatsapp.net",
      "to":          "91XXXXXXXXXX@s.whatsapp.net",
      "body":        "Thank you, I am interested.",
      "timestamp":   1730551200,
      "messageType": "text",
      "fromMe":      false,
      "isGroup":     false
    }
    ```

    Returns 200 in all cases so the bridge does not retry unnecessarily.
    """
    try:
        payload = await request.json()
    except Exception:
        logger.warning("WA_INBOUND_INVALID_JSON")
        return {"status": "error", "detail": "Invalid JSON body."}

    if not isinstance(payload, dict):
        return {"status": "error", "detail": "Expected a JSON object."}

    logger.info(
        "WA_INBOUND_RECEIVED | type=%s | fromMe=%s | isGroup=%s",
        payload.get("messageType", "unknown"),
        payload.get("fromMe", "?"),
        payload.get("isGroup", "?"),
    )

    try:
        log = process_inbound_whatsapp(db=db, payload=payload)
        if log:
            return {"status": "stored", "log_id": log.id}
        return {"status": "skipped"}
    except Exception as exc:
        logger.error("WA_INBOUND_PROCESSING_ERROR | err=%s", type(exc).__name__)
        # Return 200 so bridge doesn't retry; log error for ops team
        return {"status": "error", "detail": "Internal processing error — check server logs."}


# ─────────────────────────────────────────────────────────────────────────────
# Health — lets the bridge confirm the endpoint is reachable
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/health", summary="Inbound webhook health check", include_in_schema=False)
def inbound_health():
    secret_configured = bool(settings.INBOUND_WEBHOOK_SECRET and settings.INBOUND_WEBHOOK_SECRET.strip())
    return {
        "inbound_whatsapp": "configured" if secret_configured else "unconfigured",
        "imap_configured": bool(
            settings.IMAP_HOST and settings.IMAP_USERNAME and settings.IMAP_PASSWORD
        ),
    }
