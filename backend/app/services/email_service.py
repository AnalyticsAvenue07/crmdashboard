"""
Email service — SMTP-based email delivery using Python stdlib smtplib.
Reads all credentials from server-side environment variables.
Never exposes credentials in logs, API responses, or errors.
"""
import logging
import smtplib
import ssl
import hashlib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr
from typing import Optional, Tuple

from app.core.config import settings

logger = logging.getLogger("telecrm_analytics.email_service")

# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _is_email_configured() -> bool:
    """Return True only when all required SMTP settings are present."""
    required = [
        settings.SMTP_HOST,
        settings.SMTP_USERNAME,
        settings.SMTP_PASSWORD,
        settings.SMTP_FROM_EMAIL,
    ]
    return all(v and v.strip() for v in required)


def _missing_smtp_vars() -> list[str]:
    """Return a list of missing SMTP variable names (not their values)."""
    missing = []
    if not settings.SMTP_HOST:
        missing.append("SMTP_HOST")
    if not settings.SMTP_USERNAME:
        missing.append("SMTP_USERNAME")
    if not settings.SMTP_PASSWORD:
        missing.append("SMTP_PASSWORD")
    if not settings.SMTP_FROM_EMAIL:
        missing.append("SMTP_FROM_EMAIL")
    return missing


def _build_message(
    to_address: str,
    subject: str,
    body: str,
) -> MIMEMultipart:
    """Build a MIME email message with plain-text body."""
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = formataddr(
        (settings.SMTP_FROM_NAME or "TeleCRM", settings.SMTP_FROM_EMAIL)
    )
    msg["To"] = to_address

    # Plain-text part
    part = MIMEText(body, "plain", "utf-8")
    msg.attach(part)
    return msg


# ─────────────────────────────────────────────────────────────────────────────
# Main send function
# ─────────────────────────────────────────────────────────────────────────────

def send_email(
    to_address: str,
    subject: str,
    body: str,
    timeout: int = 20,
) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Send an email via SMTP.

    Returns (success: bool, message_id: Optional[str], error: Optional[str]).
    Never raises — always returns a result tuple.
    Credentials are NOT included in error messages.
    """
    missing = _missing_smtp_vars()
    if missing:
        err = f"Email service is not configured. Missing variables: {', '.join(missing)}"
        logger.error("EMAIL_CONFIG_MISSING | vars=%s", ", ".join(missing))
        return False, None, err

    host = settings.SMTP_HOST.strip()
    port = settings.SMTP_PORT
    username = settings.SMTP_USERNAME.strip()
    password = settings.SMTP_PASSWORD  # never logged
    use_tls = settings.SMTP_TLS

    msg = _build_message(to_address, subject, body)
    message_id: Optional[str] = None

    try:
        if use_tls and port == 465:
            # Implicit TLS (SMTPS)
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, context=context, timeout=timeout) as server:
                server.login(username, password)
                refused = server.sendmail(
                    settings.SMTP_FROM_EMAIL, [to_address], msg.as_string()
                )
                if refused:
                    logger.warning("EMAIL_PARTIAL_REFUSED | refused=%s", list(refused.keys()))
                message_id = msg["Message-ID"] or None
        else:
            # Plain SMTP with optional STARTTLS
            with smtplib.SMTP(host, port, timeout=timeout) as server:
                server.ehlo()
                if use_tls:
                    context = ssl.create_default_context()
                    server.starttls(context=context)
                    server.ehlo()
                server.login(username, password)
                refused = server.sendmail(
                    settings.SMTP_FROM_EMAIL, [to_address], msg.as_string()
                )
                if refused:
                    logger.warning("EMAIL_PARTIAL_REFUSED | refused=%s", list(refused.keys()))
                message_id = msg["Message-ID"] or None

        logger.info(
            "EMAIL_SENT | to=%s | subject_hash=%s",
            to_address,
            hashlib.sha256(subject.encode()).hexdigest()[:8],
        )
        return True, message_id, None

    except smtplib.SMTPAuthenticationError:
        logger.error("EMAIL_AUTH_FAILED | host=%s | user=[REDACTED]", host)
        return False, None, "SMTP authentication failed. Check SMTP_USERNAME and SMTP_PASSWORD."

    except smtplib.SMTPConnectError as exc:
        logger.error("EMAIL_CONNECT_ERROR | host=%s | port=%d | err=%s", host, port, type(exc).__name__)
        return False, None, f"Could not connect to SMTP server at {host}:{port}."

    except smtplib.SMTPRecipientsRefused:
        logger.warning("EMAIL_RECIPIENT_REFUSED | to=%s", to_address)
        return False, None, f"Recipient address was rejected by the mail server: {to_address}"

    except TimeoutError:
        logger.error("EMAIL_TIMEOUT | host=%s | port=%d", host, port)
        return False, None, f"Connection to SMTP server timed out after {timeout}s."

    except ssl.SSLError as exc:
        logger.error("EMAIL_TLS_ERROR | host=%s | err=%s", host, type(exc).__name__)
        return False, None, "TLS/SSL error connecting to SMTP server."

    except smtplib.SMTPException as exc:
        logger.error("EMAIL_SMTP_ERROR | host=%s | err=%s", host, type(exc).__name__)
        return False, None, "SMTP error occurred while sending the message."

    except Exception as exc:
        logger.error("EMAIL_UNEXPECTED_ERROR | err=%s", type(exc).__name__)
        return False, None, "An unexpected error occurred while sending the email."


def check_smtp_connectivity() -> Tuple[bool, str]:
    """
    Validate SMTP connectivity without sending a real message.
    Returns (ok: bool, detail: str).
    """
    missing = _missing_smtp_vars()
    if missing:
        return False, f"Missing variables: {', '.join(missing)}"

    host = settings.SMTP_HOST.strip()
    port = settings.SMTP_PORT
    username = settings.SMTP_USERNAME.strip()
    password = settings.SMTP_PASSWORD
    use_tls = settings.SMTP_TLS

    try:
        if use_tls and port == 465:
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, context=context, timeout=10) as server:
                server.login(username, password)
        else:
            with smtplib.SMTP(host, port, timeout=10) as server:
                server.ehlo()
                if use_tls:
                    context = ssl.create_default_context()
                    server.starttls(context=context)
                    server.ehlo()
                server.login(username, password)
        return True, "SMTP connection successful."
    except smtplib.SMTPAuthenticationError:
        return False, "SMTP authentication failed. Check SMTP_USERNAME and SMTP_PASSWORD."
    except Exception as exc:
        return False, f"SMTP connectivity check failed: {type(exc).__name__}"
