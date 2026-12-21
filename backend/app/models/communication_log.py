"""
CommunicationLog model — records every email and WhatsApp send attempt and
reply per lead. Supports both OUTBOUND (sent by CRM) and INBOUND (received
from lead) messages for full two-way communication history.
"""
from datetime import datetime
from typing import Optional
from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.core.timezone import get_utc_now

# Use JSONB on PostgreSQL for efficient JSON querying; fallback to JSON otherwise
JsonType = JSON().with_variant(JSONB(), "postgresql")


class CommunicationLog(Base):
    __tablename__ = "communication_logs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)

    # Lead reference — scopes every log entry to a specific lead
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)

    # Channel: "email" or "whatsapp"
    channel = Column(String(20), nullable=False, index=True)

    # Direction: "OUTBOUND" (CRM → lead) or "INBOUND" (lead → CRM)
    direction = Column(String(10), nullable=False, default="OUTBOUND", index=True)

    # Recipient contact used at send time (email address or phone number)
    # For INBOUND messages, this is the CRM's address (who received the message)
    recipient = Column(String(255), nullable=False)

    # Sender — populated for INBOUND messages (the lead's address/phone)
    # For OUTBOUND messages, this is the CRM's from-address (optional/implicit)
    sender = Column(String(255), nullable=True, index=True)

    # Email-specific fields (nullable for WhatsApp)
    subject = Column(String(500), nullable=True)

    # Message body (plain text representation; for email this is the text version)
    body = Column(Text, nullable=True)

    # Template identifier used, if any (OUTBOUND only)
    template_id = Column(String(100), nullable=True)

    # Provider message ID returned by the bridge / SMTP server (OUTBOUND)
    # or the provider's ID for the incoming message (INBOUND)
    provider_message_id = Column(String(255), nullable=True)

    # For INBOUND emails: the Message-ID of the email being replied to (thread matching)
    in_reply_to_message_id = Column(String(500), nullable=True, index=True)

    # Message type: "text", "image", "document", "audio", "video", "unknown"
    message_type = Column(String(50), nullable=True, default="text")

    # Idempotency key to prevent duplicate submissions (OUTBOUND)
    # For INBOUND, set to "inbound_<channel>_<provider_message_id>" for dedup
    idempotency_key = Column(String(64), unique=True, nullable=False, index=True)

    # Delivery state:
    #   OUTBOUND: PENDING, SENT, DELIVERED, FAILED, UNKNOWN
    #   INBOUND:  RECEIVED
    status = Column(String(20), nullable=False, default="PENDING", index=True)

    # Sanitised failure reason (no credentials or stack traces)
    failure_reason = Column(String(500), nullable=True)

    # Provider/channel-specific extra data (JID, thread ID, etc.)
    # Note: named message_metadata because 'metadata' is reserved by SQLAlchemy DeclarativeBase
    message_metadata = Column("message_metadata", JsonType, nullable=True)

    # Timestamps
    requested_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    sent_at = Column(DateTime(timezone=True), nullable=True)
    # For INBOUND: when the message was actually received by the provider
    received_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now, onupdate=get_utc_now)

    lead = relationship("Lead")

    __table_args__ = (
        Index("ix_comm_log_lead_channel", "lead_id", "channel"),
        Index("ix_comm_log_lead_requested", "lead_id", "requested_at"),
        Index("ix_comm_log_direction", "direction"),
        Index("ix_comm_log_sender", "sender"),
        Index("ix_comm_log_provider_msg_channel", "provider_message_id", "channel"),
        Index("ix_comm_log_in_reply_to", "in_reply_to_message_id"),
    )


class ImapSyncState(Base):
    """
    Tracks the last-processed IMAP UID per mailbox so that the IMAP polling
    job does not re-process already-seen emails across restarts.
    """
    __tablename__ = "imap_sync_state"

    id = Column(Integer, primary_key=True, autoincrement=True)

    # Mailbox name (e.g. "INBOX")
    mailbox = Column(String(255), nullable=False, unique=True, index=True)

    # The highest UID we have successfully processed.  0 means "start from now".
    last_seen_uid = Column(Integer, nullable=False, default=0)

    # When was the last poll attempt (for monitoring / alerting)
    last_polled_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now, onupdate=get_utc_now)

