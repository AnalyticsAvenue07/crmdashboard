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
from urllib.parse import urlsplit, urlunsplit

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

    # 12-digit Indian mobile with 91 country code but missing +
    if re.match(r"^91[6-9]\d{9}$", cleaned):
        return "+" + cleaned, None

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

def _safe_bridge_target(url: str) -> str:
    """Return scheme://host[:port]/path with any userinfo, query, or fragment stripped."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        if parts.port:
            host = f"{host}:{parts.port}"
        return urlunsplit((parts.scheme, host, parts.path, "", ""))
    except Exception:
        return "[INVALID_URL]"


def _join_bridge_url(base_url: str, endpoint: str, default_endpoint: str) -> str:
    """Safely join base bridge URL and endpoint path with a single slash."""
    raw_path = (endpoint or default_endpoint).strip() or default_endpoint
    clean_path = "/" + raw_path.lstrip("/")
    parts = urlsplit(base_url.strip())
    if parts.scheme and parts.netloc:
        base_path = parts.path.rstrip("/")
        return urlunsplit((parts.scheme, parts.netloc, base_path + clean_path, parts.query, parts.fragment))
    return base_url.rstrip("/") + clean_path


def _extract_error_meta(resp: httpx.Response) -> Tuple[str, Optional[str], Optional[str]]:
    """Extract (reason, error_category, stage) from a bridge HTTP error response."""
    category: Optional[str] = None
    stage: Optional[str] = None
    try:
        err_data = resp.json()
        if isinstance(err_data, dict):
            reason = err_data.get("error") or err_data.get("message") or str(resp.text)[:200]
            raw_cat = err_data.get("errorCategory")
            raw_stage = err_data.get("stage")
            if isinstance(raw_cat, str):
                category = raw_cat[:64]
            if isinstance(raw_stage, str):
                stage = raw_stage[:64]
        else:
            reason = str(resp.text)[:200]
    except Exception:
        reason = str(resp.text)[:200]
    return str(reason)[:200], category, stage


def _extract_error_reason(resp: httpx.Response) -> str:
    """Extract a sanitised error message from a bridge HTTP error response."""
    reason, _, _ = _extract_error_meta(resp)
    return reason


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

    bridge_url = settings.WHATSAPP_BRIDGE_URL
    send_endpoint = settings.WHATSAPP_BRIDGE_SEND_ENDPOINT or "/send"
    full_url = _join_bridge_url(bridge_url, send_endpoint, "/send")
    safe_target = _safe_bridge_target(full_url)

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

        elif resp.status_code in (400, 404, 422):
            # Bridge-level validation / invalid recipient / unregistered / session lookup error — definitive failure
            reason, category, stage = _extract_error_meta(resp)
            logger.warning(
                "WHATSAPP_BRIDGE_REJECTED | status=%d | category=%s | stage=%s | reason=%s",
                resp.status_code,
                category or "unknown",
                stage or "unknown",
                reason,
            )
            return False, None, f"WhatsApp bridge rejected the message: {reason}", "FAILED"

        elif resp.status_code in (401, 403):
            logger.error("WHATSAPP_AUTH_FAILED | status=%d", resp.status_code)
            return False, None, "WhatsApp bridge authentication failed.", "FAILED"

        elif resp.status_code == 429:
            reason, category, stage = _extract_error_meta(resp)
            logger.warning(
                "WHATSAPP_RATE_LIMITED | status=429 | category=%s | stage=%s | reason=%s",
                category or "rate_limit",
                stage or "unknown",
                reason,
            )
            return False, None, f"WhatsApp bridge rate limit exceeded: {reason}", "FAILED"

        elif resp.status_code == 503:
            reason, category, stage = _extract_error_meta(resp)
            logger.error(
                "WHATSAPP_BRIDGE_UNAVAILABLE | status=503 | category=%s | stage=%s | reason=%s",
                category or "unavailable",
                stage or "unknown",
                reason,
            )
            return False, None, f"WhatsApp bridge unavailable: {reason}", "FAILED"

        elif resp.status_code == 504:
            reason, category, stage = _extract_error_meta(resp)
            logger.error(
                "WHATSAPP_BRIDGE_TIMEOUT | status=504 | category=%s | stage=%s | reason=%s",
                category or "unknown",
                stage or "unknown",
                reason,
            )
            return (
                False,
                None,
                (
                    f"WhatsApp bridge timed out while sending ({reason}). "
                    "The message may or may not have been delivered. Do not retry automatically."
                ),
                "UNKNOWN",
            )

        else:
            reason, category, stage = _extract_error_meta(resp)
            logger.error(
                "WHATSAPP_BRIDGE_ERROR | status=%d | category=%s | stage=%s | reason=%s",
                resp.status_code,
                category or "unknown",
                stage or "unknown",
                reason,
            )
            return (
                False,
                None,
                (
                    f"WhatsApp bridge returned an unexpected status: {resp.status_code}. "
                    "The message outcome is unknown — do not retry automatically."
                ),
                "UNKNOWN",
            )

    except httpx.TimeoutException:
        # IMPORTANT: timeout does NOT mean the message wasn't delivered.
        # The bridge may have accepted and queued it. Return UNKNOWN.
        logger.error("WHATSAPP_TIMEOUT | target=%s | timeout=%ds", safe_target, timeout)
        return (
            False,
            None,
            (
                "The WhatsApp bridge did not respond within the timeout. "
                "The message may or may not have been delivered. Do not retry automatically."
            ),
            "UNKNOWN",
        )

    except httpx.ConnectError as exc:
        logger.error(
            "WHATSAPP_CONNECT_ERROR | target=%s | err_type=%s | detail=%s",
            safe_target,
            type(exc).__name__,
            str(exc)[:200],
        )
        return False, None, "Could not connect to the WhatsApp bridge. It may be offline.", "FAILED"

    except Exception as exc:
        logger.error("WHATSAPP_UNEXPECTED_ERROR | err=%s", type(exc).__name__)
        return False, None, "An unexpected error occurred while sending the WhatsApp message.", "UNKNOWN"


def check_bridge_connectivity() -> Tuple[bool, str]:
    """Test WhatsApp bridge connectivity without sending a real message."""
    if not _is_bridge_configured():
        return False, "WHATSAPP_BRIDGE_URL is not configured."

    bridge_url = settings.WHATSAPP_BRIDGE_URL
    health_path = settings.WHATSAPP_BRIDGE_HEALTH_ENDPOINT or "/health"
    full_url = _join_bridge_url(bridge_url, health_path, "/health")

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
            try:
                data = resp.json()
            except Exception:
                data = None
            if isinstance(data, dict) and ("socketReady" in data or "connected" in data or "state" in data):
                state = data.get("state") or "unknown"
                authenticated = bool(data.get("authenticated", False))
                socket_ready = bool(
                    data.get("socketReady")
                    if "socketReady" in data
                    else data.get("connected", False)
                )
                if socket_ready:
                    return True, f"Bridge health check OK (state: {state}, socket ready)."
                if data.get("initTimedOut"):
                    return False, f"Bridge health check degraded (state: {state}, initialization timed out)."
                if data.get("pendingNotifications"):
                    return False, f"Bridge health check initializing (state: {state}, pending notifications)."
                if authenticated and not socket_ready:
                    return False, f"Bridge health check degraded (state: {state}, authenticated but socket not ready)."
                return False, f"Bridge health check not ready (state: {state})."
            return True, f"Bridge health check OK (status {resp.status_code})."
        return False, f"Bridge health check returned status {resp.status_code}."
    except Exception as exc:
        return False, f"Bridge connectivity check failed: {type(exc).__name__}"
