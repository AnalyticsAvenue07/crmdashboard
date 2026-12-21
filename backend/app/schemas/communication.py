"""
Pydantic schemas for communication (email + WhatsApp) endpoints.
"""
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator, model_validator
import re


# ─────────────────────────────────────────────────────────────────────────────
# Shared
# ─────────────────────────────────────────────────────────────────────────────

class TemplateItem(BaseModel):
    id: str
    name: str
    subject: Optional[str] = None   # email only
    body: str
    channel: str  # "email" | "whatsapp" | "both"


# ─────────────────────────────────────────────────────────────────────────────
# Email
# ─────────────────────────────────────────────────────────────────────────────

class SendEmailRequest(BaseModel):
    """
    Request body for POST /api/leads/{lead_id}/communicate/email.
    The backend resolves the authoritative recipient from the database using lead_id.
    An override_recipient can be supplied but is validated and explicitly recorded.
    """
    subject: str
    body: str
    template_id: Optional[str] = None
    idempotency_key: str                    # client-generated UUID to prevent duplicates
    override_recipient: Optional[str] = None  # optional validated override

    @field_validator("subject")
    @classmethod
    def subject_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Subject must not be empty.")
        if len(v) > 500:
            raise ValueError("Subject must not exceed 500 characters.")
        return v

    @field_validator("body")
    @classmethod
    def body_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Message body must not be empty.")
        if len(v) > 50_000:
            raise ValueError("Message body must not exceed 50,000 characters.")
        return v

    @field_validator("idempotency_key")
    @classmethod
    def key_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v or len(v) < 8 or len(v) > 64:
            raise ValueError("idempotency_key must be 8–64 characters.")
        return v

    @field_validator("override_recipient")
    @classmethod
    def validate_override(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            return None
        email_re = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")
        if not email_re.match(v):
            raise ValueError(f"override_recipient '{v}' is not a valid email address.")
        return v


class SendEmailResponse(BaseModel):
    status: str                  # "sent" | "failed" | "queued"
    log_id: int
    recipient: str
    provider_message_id: Optional[str] = None
    message: str


# ─────────────────────────────────────────────────────────────────────────────
# WhatsApp
# ─────────────────────────────────────────────────────────────────────────────

class SendWhatsAppRequest(BaseModel):
    """
    Request body for POST /api/leads/{lead_id}/communicate/whatsapp.
    Backend resolves authoritative phone from DB. Phone override allowed only when
    explicitly validated.
    """
    body: str
    template_id: Optional[str] = None
    idempotency_key: str
    override_phone: Optional[str] = None   # optional override, validated server-side

    @field_validator("body")
    @classmethod
    def body_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Message body must not be empty.")
        if len(v) > 4096:
            raise ValueError("WhatsApp message must not exceed 4,096 characters.")
        return v

    @field_validator("idempotency_key")
    @classmethod
    def key_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v or len(v) < 8 or len(v) > 64:
            raise ValueError("idempotency_key must be 8–64 characters.")
        return v

    @field_validator("override_phone")
    @classmethod
    def validate_override_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            return None
        # Normalize: keep only digits and leading +
        digits = re.sub(r"[^\d+]", "", v)
        if not re.match(r"^\+\d{7,15}$", digits):
            raise ValueError(
                f"override_phone '{v}' must be in international format (+CountryCodeNumber, e.g. +919876543210)."
            )
        return digits


class SendWhatsAppResponse(BaseModel):
    status: str                  # "sent" | "failed" | "unknown"
    log_id: int
    recipient: str
    provider_message_id: Optional[str] = None
    message: str


# ─────────────────────────────────────────────────────────────────────────────
# Communication History
# ─────────────────────────────────────────────────────────────────────────────

class CommunicationLogItem(BaseModel):
    id: int
    lead_id: int
    channel: str
    # "OUTBOUND" (CRM → lead) | "INBOUND" (lead → CRM)
    direction: str = "OUTBOUND"
    recipient: str
    # Populated for INBOUND messages — the lead's email/phone
    sender: Optional[str] = None
    subject: Optional[str] = None
    body: Optional[str] = None
    template_id: Optional[str] = None
    provider_message_id: Optional[str] = None
    # For inbound email thread matching
    in_reply_to_message_id: Optional[str] = None
    message_type: Optional[str] = None
    idempotency_key: str
    status: str
    failure_reason: Optional[str] = None
    requested_at: datetime
    sent_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    created_at: datetime
    message_metadata: Optional[Any] = None

    model_config = ConfigDict(from_attributes=True)


class CommunicationHistoryResponse(BaseModel):
    lead_id: int
    total: int
    items: List[CommunicationLogItem]


# ─────────────────────────────────────────────────────────────────────────────
# Templates list response
# ─────────────────────────────────────────────────────────────────────────────

class TemplatesResponse(BaseModel):
    email_templates: List[TemplateItem]
    whatsapp_templates: List[TemplateItem]
