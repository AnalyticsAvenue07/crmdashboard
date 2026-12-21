"""
WhatsApp Bridge client service.
Calls a configurable HTTP WhatsApp bridge (e.g., whatsapp-web.js REST bridge,
wa-gateway, or equivalent). All bridge credentials stay server-side.

The bridge is expected to expose a POST endpoint that accepts:
  { "phone": "<E.164>", "message": "<text>" }
and returns:
  { "id": "<message_id>", ... }   (on success)
  { "error": "<reason>" }          (on failure)

Adjust WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY and WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY
env vars if your bridge uses different field names.
"""
import hashlib
import logging
import re
import time
from typing import Optional, Tuple

import httpx

from app.core.config import settings

logger = logging.getLogger("telecrm_analytics.whatsapp_service")


# ─────────────────────────────────────────────────────────────────────────────
# Phone normalization
# ─────────────────────────────────────────────────────────────────────────────

def normalize_phone(raw: str) -> Tuple[Optional[str], Optional[str]]:
    """
    Normalize a phone number to E.164 format (+CountryCodeNumber).

    Returns (normalized: str, error: str).
    If the number is already in international format or can be resolved unambiguously,
    returns the normalized form. If ambiguous (no country code), returns an error
    asking the user to provide the full international number.
    """
    if not raw:
        return None, "Phone number is missing."

    # Strip whitespace, dashes, parentheses, dots
    cleaned = re.sub(r"[\s\-().]+", "", raw.strip())

    # Already E.164
    if re.match(r"^\+\d{7,15}$", cleaned):
        return cleaned, None

    # Starts with 00 country prefix → convert to +
    if re.match(r"^00\d{7,13}$", cleaned):
        return "+" + cleaned[2:], None

    # 10-digit Indian mobile (starts with 6-9) → assume +91
    if re.match(r"^[6-9]\d{9}$", cleaned):
        normalized = "+91" + cleaned
        logger.info("WHATSAPP_PHONE_INFERRED | raw=%s | normalized=%s", raw, normalized)
        return normalized, None

    # Cannot determine country code
    return None, (
        f"Phone number '{raw}' could not be resolved to an international format. "
        "Please provide the full number including country code (e.g. +919876543210)."
    )


# ─────────────────────────────────────────────────────────────────────────────
# Configuration checks
# ─────────────────────────────────────────────────────────────────────────────

def _is_bridge_configured() -> bool:
    return bool(settings.WHATSAPP_BRIDGE_URL and settings.WHATSAPP_BRIDGE_URL.strip())


def _missing_bridge_vars() -> list[str]:
    missing = []
    if not settings.WHATSAPP_BRIDGE_URL:
        missing.append("WHATSAPP_BRIDGE_URL")
    return missing


# ─────────────────────────────────────────────────────────────────────────────
# Main send function
# ─────────────────────────────────────────────────────────────────────────────

def send_whatsapp(
    phone: str,
    message: str,
    timeout: int = 30,
) -> Tuple[bool, Optional[str], Optional[str], str]:
    """
    Send a WhatsApp message via the configured HTTP bridge.

    Returns (success: bool, message_id: Optional[str], error: Optional[str], final_status: str).
    final_status is one of: "SENT", "FAILED", "UNKNOWN"

    Never raises — always returns a result tuple.
    Bridge credentials and internal URLs are NOT included in error messages returned to the client.
    """
    missing = _missing_bridge_vars()
    if missing:
        err = f"WhatsApp bridge is not configured. Missing variables: {', '.join(missing)}"
        logger.error("WHATSAPP_CONFIG_MISSING | vars=%s", ", ".join(missing))
        return False, None, err, "FAILED"

    bridge_url = settings.WHATSAPP_BRIDGE_URL.rstrip("/")
    send_endpoint = settings.WHATSAPP_BRIDGE_SEND_ENDPOINT or "/send"
    full_url = bridge_url + send_endpoint

    phone_key = settings.WHATSAPP_BRIDGE_PAYLOAD_PHONE_KEY or "to"
    message_key = settings.WHATSAPP_BRIDGE_PAYLOAD_MESSAGE_KEY or "message"

    payload: dict = {phone_key: phone, message_key: message}

    # Add API key header and correlation header
    req_correlation_id = f"wa_{int(time.time())}_{hashlib.sha256(phone.encode()).hexdigest()[:6]}"
    headers: dict = {
        "Content-Type": "application/json",
        "X-Correlation-Id": req_correlation_id,
        "X-Request-Id": req_correlation_id,
    }
    if settings.WHATSAPP_BRIDGE_API_KEY:
        key_header = settings.WHATSAPP_BRIDGE_HEADER_NAME or "Authorization"
        key_value = settings.WHATSAPP_BRIDGE_API_KEY
        if key_header.lower() == "authorization" and not key_value.startswith("Bearer "):
            key_value = f"Bearer {key_value}"
        headers[key_header] = key_value

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(full_url, json=payload, headers=headers)

        if resp.status_code in (200, 201, 202):
            try:
                data = resp.json()
            except Exception:
                data = {}

            # Extract message ID from common response fields (Baileys returns messageId)
            key_val = data.get("key")
            key_id = key_val.get("id") if isinstance(key_val, dict) else None
            msg_id = (
                data.get("messageId")
                or data.get("id")
                or data.get("message_id")
                or data.get("_serialized")
                or key_id
            )

            logger.info(
                "WHATSAPP_SENT | phone_hash=%s | msg_id=%s",
                hashlib.sha256(phone.encode()).hexdigest()[:8],
                msg_id,
            )
            return True, msg_id, None, "SENT"

        elif resp.status_code in (400, 422):
            # Bridge-level validation error — treat as definitive failure
            try:
                err_data = resp.json()
                reason = err_data.get("error") or err_data.get("message") or str(resp.text)[:200]
            except Exception:
                reason = str(resp.text)[:200]
            logger.warning("WHATSAPP_BRIDGE_REJECTED | status=%d | reason=%s", resp.status_code, reason)
            return False, None, f"WhatsApp bridge rejected the message: {reason}", "FAILED"

        elif resp.status_code == 401:
            logger.error("WHATSAPP_AUTH_FAILED | status=401")
            return False, None, "WhatsApp bridge authentication failed.", "FAILED"

        else:
            logger.error("WHATSAPP_BRIDGE_ERROR | status=%d", resp.status_code)
            return False, None, f"WhatsApp bridge returned an unexpected status: {resp.status_code}.", "UNKNOWN"

    except httpx.TimeoutException:
        # IMPORTANT: timeout does NOT mean the message wasn't delivered.
        # The bridge may have accepted and queued it. Return UNKNOWN.
        logger.error("WHATSAPP_TIMEOUT | url=%s | timeout=%ds", full_url, timeout)
        return (
            False,
            None,
            (
                "The WhatsApp bridge did not respond within the timeout. "
                "The message may or may not have been delivered. Do not retry automatically."
            ),
            "UNKNOWN",
        )

    except httpx.ConnectError:
        logger.error("WHATSAPP_CONNECT_ERROR | bridge_url=[REDACTED]")
        return False, None, "Could not connect to the WhatsApp bridge. It may be offline.", "FAILED"

    except Exception as exc:
        logger.error("WHATSAPP_UNEXPECTED_ERROR | err=%s", type(exc).__name__)
        return False, None, "An unexpected error occurred while sending the WhatsApp message.", "UNKNOWN"


def check_bridge_connectivity() -> Tuple[bool, str]:
    """Test WhatsApp bridge connectivity without sending a real message."""
    if not _is_bridge_configured():
        return False, "WHATSAPP_BRIDGE_URL is not configured."

    bridge_url = settings.WHATSAPP_BRIDGE_URL.rstrip("/")
    health_path = settings.WHATSAPP_BRIDGE_HEALTH_ENDPOINT or "/health"
    full_url = bridge_url + health_path

    headers: dict = {}
    if settings.WHATSAPP_BRIDGE_API_KEY:
        key_header = settings.WHATSAPP_BRIDGE_HEADER_NAME or "Authorization"
        key_value = settings.WHATSAPP_BRIDGE_API_KEY
        if key_header.lower() == "authorization" and not key_value.startswith("Bearer "):
            key_value = f"Bearer {key_value}"
        headers[key_header] = key_value

    try:
        with httpx.Client(timeout=8) as client:
            resp = client.get(full_url, headers=headers)
        if resp.status_code < 400:
            return True, f"Bridge health check OK (status {resp.status_code})."
        return False, f"Bridge health check returned status {resp.status_code}."
    except Exception as exc:
        return False, f"Bridge connectivity check failed: {type(exc).__name__}"
