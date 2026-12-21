"""
IMAP polling service — receives email replies sent to the CRM's inbox.

Uses Python stdlib imaplib (no extra dependency required).
Polls on a configurable interval managed by the APScheduler.

Design principles:
  - Never logs credentials, passwords, or message content (only hashes).
  - Uses UID-based checkpoint stored in imap_sync_state to avoid reprocessing.
  - One failure to process a single email never stops processing of subsequent emails.
  - Reconnects cleanly on transient network/server errors.
  - Runs in a thread-pool executor so it doesn't block the asyncio event loop.
"""

import asyncio
import email
import email.policy
import hashlib
import imaplib
import logging
import re
import ssl
from datetime import datetime, timezone
from email.header import decode_header, make_header
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.timezone import get_utc_now
from app.services.inbound_service import process_inbound_email

logger = logging.getLogger("telecrm_analytics.imap_service")

# ─────────────────────────────────────────────────────────────────────────────
# Configuration helpers
# ─────────────────────────────────────────────────────────────────────────────

def _is_imap_configured() -> bool:
    """Return True only when all required IMAP settings are present."""
    return all([
        settings.IMAP_HOST and settings.IMAP_HOST.strip(),
        settings.IMAP_USERNAME and settings.IMAP_USERNAME.strip(),
        settings.IMAP_PASSWORD and settings.IMAP_PASSWORD.strip(),
    ])


def _missing_imap_vars() -> List[str]:
    missing = []
    if not settings.IMAP_HOST:
        missing.append("IMAP_HOST")
    if not settings.IMAP_USERNAME:
        missing.append("IMAP_USERNAME")
    if not settings.IMAP_PASSWORD:
        missing.append("IMAP_PASSWORD")
    return missing


# ─────────────────────────────────────────────────────────────────────────────
# IMAP connection
# ─────────────────────────────────────────────────────────────────────────────

def _connect_imap() -> imaplib.IMAP4:
    """Open and authenticate an IMAP connection. Raises on failure."""
    host = settings.IMAP_HOST.strip()
    port = settings.IMAP_PORT
    username = settings.IMAP_USERNAME.strip()
    password = settings.IMAP_PASSWORD  # never logged

    if settings.IMAP_USE_SSL:
        ctx = ssl.create_default_context()
        imap = imaplib.IMAP4_SSL(host, port, ssl_context=ctx)
    else:
        imap = imaplib.IMAP4(host, port)

    imap.login(username, password)
    logger.info("IMAP_CONNECTED | host=%s | port=%d", host, port)
    return imap


# ─────────────────────────────────────────────────────────────────────────────
# UID checkpoint helpers (stored in imap_sync_state)
# ─────────────────────────────────────────────────────────────────────────────

def _get_last_seen_uid(db: Session, mailbox: str) -> int:
    from app.models.communication_log import ImapSyncState
    state = db.query(ImapSyncState).filter(ImapSyncState.mailbox == mailbox).first()
    return state.last_seen_uid if state else 0


def _update_last_seen_uid(db: Session, mailbox: str, uid: int) -> None:
    from app.models.communication_log import ImapSyncState
    state = db.query(ImapSyncState).filter(ImapSyncState.mailbox == mailbox).first()
    if state is None:
        state = ImapSyncState(
            mailbox=mailbox,
            last_seen_uid=uid,
            last_polled_at=get_utc_now(),
        )
        db.add(state)
    else:
        state.last_seen_uid = uid
        state.last_polled_at = get_utc_now()
    db.commit()


def _touch_poll_time(db: Session, mailbox: str) -> None:
    """Update last_polled_at even if no new messages were found."""
    from app.models.communication_log import ImapSyncState
    state = db.query(ImapSyncState).filter(ImapSyncState.mailbox == mailbox).first()
    if state is None:
        state = ImapSyncState(mailbox=mailbox, last_seen_uid=0, last_polled_at=get_utc_now())
        db.add(state)
    else:
        state.last_polled_at = get_utc_now()
    db.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Email parsing helpers
# ─────────────────────────────────────────────────────────────────────────────

def _decode_header_value(raw: Optional[str]) -> str:
    """Decode a potentially RFC-2047-encoded email header to a plain string."""
    if not raw:
        return ""
    try:
        return str(make_header(decode_header(raw)))
    except Exception:
        return raw or ""


def _extract_body(msg: email.message.Message) -> str:
    """Extract plain-text body from an email message, handling multipart."""
    body_parts = []

    if msg.is_multipart():
        for part in msg.walk():
            ct = part.get_content_type()
            cd = part.get("Content-Disposition", "")
            if ct == "text/plain" and "attachment" not in cd:
                try:
                    charset = part.get_content_charset() or "utf-8"
                    payload = part.get_payload(decode=True)
                    if payload:
                        body_parts.append(payload.decode(charset, errors="replace"))
                except Exception:
                    pass
    else:
        if msg.get_content_type() == "text/plain":
            try:
                charset = msg.get_content_charset() or "utf-8"
                payload = msg.get_payload(decode=True)
                if payload:
                    body_parts.append(payload.decode(charset, errors="replace"))
            except Exception:
                pass

    return "\n".join(body_parts).strip()


def _parse_address(header_value: str) -> str:
    """Extract a bare email address from a 'Name <email>' header value."""
    if not header_value:
        return ""
    m = re.search(r"<([^>]+)>", header_value)
    if m:
        return m.group(1).strip().lower()
    # Bare address
    parts = header_value.strip().split()
    for p in parts:
        if "@" in p:
            return p.strip("<>").lower()
    return header_value.strip().lower()


def _parse_message(raw_data: bytes) -> Optional[dict]:
    """
    Parse a raw email bytes blob into a structured dict.
    Returns None if parsing fails entirely.
    """
    try:
        msg = email.message_from_bytes(raw_data, policy=email.policy.compat32)
    except Exception as exc:
        logger.warning("IMAP_PARSE_FAILED | err=%s", type(exc).__name__)
        return None

    from_raw = _decode_header_value(msg.get("From", ""))
    to_raw = _decode_header_value(msg.get("To", ""))
    subject = _decode_header_value(msg.get("Subject", ""))
    message_id = (msg.get("Message-ID") or "").strip()
    in_reply_to = (msg.get("In-Reply-To") or "").strip()
    references_raw = (msg.get("References") or "").strip()

    # Parse received date
    date_str = msg.get("Date", "")
    received_at: Optional[datetime] = None
    try:
        from email.utils import parsedate_to_datetime
        received_at = parsedate_to_datetime(date_str)
        if received_at.tzinfo is None:
            received_at = received_at.replace(tzinfo=timezone.utc)
    except Exception:
        received_at = get_utc_now()

    sender = _parse_address(from_raw)
    recipient = _parse_address(to_raw)
    body = _extract_body(msg)

    # References can be a space-separated list; take the last one as most-recent parent
    references = [r.strip() for r in references_raw.split() if r.strip()]
    parent_message_id = in_reply_to or (references[-1] if references else None)

    return {
        "from_address": sender,
        "to_address": recipient,
        "subject": subject,
        "body": body,
        "message_id": message_id,
        "in_reply_to": in_reply_to,
        "references": references,
        "parent_message_id": parent_message_id,
        "received_at": received_at,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Main polling function (runs in thread executor, uses its own DB session)
# ─────────────────────────────────────────────────────────────────────────────

def poll_imap_inbox() -> None:
    """
    Synchronous function — called from the APScheduler job (thread executor).

    Steps:
      1. Check IMAP configuration.
      2. Open IMAP connection.
      3. Fetch UIDs > last_seen_uid.
      4. Parse each message.
      5. Call inbound_service to store as INBOUND communication_log.
      6. Update checkpoint.
    """
    if not _is_imap_configured():
        missing = _missing_imap_vars()
        logger.debug("IMAP_SKIPPED | not configured | missing=%s", missing)
        return

    mailbox = settings.IMAP_MAILBOX or "INBOX"
    imap = None

    db = SessionLocal()
    try:
        _touch_poll_time(db, mailbox)
        last_uid = _get_last_seen_uid(db, mailbox)

        # Connect
        try:
            imap = _connect_imap()
        except imaplib.IMAP4.error as exc:
            logger.error("IMAP_AUTH_FAILED | err=%s", type(exc).__name__)
            return
        except OSError as exc:
            logger.error("IMAP_CONNECT_ERROR | err=%s", type(exc).__name__)
            return
        except ssl.SSLError as exc:
            logger.error("IMAP_TLS_ERROR | err=%s", type(exc).__name__)
            return

        # Select mailbox
        try:
            status, data = imap.select(mailbox, readonly=True)
            if status != "OK":
                logger.error("IMAP_SELECT_FAILED | mailbox=%s | status=%s", mailbox, status)
                return
        except Exception as exc:
            logger.error("IMAP_SELECT_ERROR | err=%s", type(exc).__name__)
            return

        # Search for UIDs greater than last seen
        uid_criterion = f"UID {last_uid + 1}:*" if last_uid > 0 else "ALL"
        try:
            typ, uid_data = imap.uid("SEARCH", None, uid_criterion)
            if typ != "OK":
                logger.warning("IMAP_SEARCH_FAILED | criterion=%s", uid_criterion)
                return
        except Exception as exc:
            logger.error("IMAP_SEARCH_ERROR | err=%s", type(exc).__name__)
            return

        uids = [int(u) for u in (uid_data[0] or b"").split() if u.strip()]
        # Filter to strictly > last_uid (the * range can return last_uid itself)
        uids = [u for u in uids if u > last_uid]

        if not uids:
            logger.debug("IMAP_POLL_DONE | new_messages=0 | mailbox=%s", mailbox)
            return

        logger.info("IMAP_NEW_MESSAGES | count=%d | mailbox=%s", len(uids), mailbox)

        highest_processed = last_uid

        for uid in sorted(uids):
            try:
                typ, msg_data = imap.uid("FETCH", str(uid), "(RFC822)")
                if typ != "OK" or not msg_data or not msg_data[0]:
                    logger.warning("IMAP_FETCH_FAILED | uid=%d", uid)
                    highest_processed = max(highest_processed, uid)
                    continue

                raw_bytes = msg_data[0][1]
                if not isinstance(raw_bytes, bytes):
                    highest_processed = max(highest_processed, uid)
                    continue

                parsed = _parse_message(raw_bytes)
                if parsed is None:
                    logger.warning("IMAP_PARSE_SKIP | uid=%d", uid)
                    highest_processed = max(highest_processed, uid)
                    continue

                # Skip messages sent BY us (avoid recording our own outgoing as inbound)
                our_email = (settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME or "").strip().lower()
                if our_email and parsed["from_address"].lower() == our_email:
                    logger.debug("IMAP_SKIP_OWN_MESSAGE | uid=%d", uid)
                    highest_processed = max(highest_processed, uid)
                    continue

                # Delegate to inbound_service for lead matching and DB persistence
                try:
                    process_inbound_email(db=db, parsed=parsed)
                except Exception as exc:
                    logger.error(
                        "IMAP_PROCESS_ERROR | uid=%d | err=%s",
                        uid, type(exc).__name__,
                    )
                    # Continue processing remaining messages

                highest_processed = max(highest_processed, uid)

            except Exception as exc:
                logger.error("IMAP_MESSAGE_ERROR | uid=%d | err=%s", uid, type(exc).__name__)
                highest_processed = max(highest_processed, uid)
                continue

        # Save new checkpoint
        if highest_processed > last_uid:
            _update_last_seen_uid(db, mailbox, highest_processed)
            logger.info("IMAP_CHECKPOINT_UPDATED | uid=%d", highest_processed)

    except Exception as exc:
        logger.error("IMAP_POLL_UNEXPECTED | err=%s", type(exc).__name__)
    finally:
        if imap:
            try:
                imap.close()
                imap.logout()
            except Exception:
                pass
        db.close()


# ─────────────────────────────────────────────────────────────────────────────
# Async wrapper for APScheduler
# ─────────────────────────────────────────────────────────────────────────────

async def poll_imap_inbox_async() -> None:
    """
    Async wrapper that runs the synchronous poll_imap_inbox() in a thread-pool
    executor so it does not block the FastAPI event loop.
    """
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, poll_imap_inbox)
