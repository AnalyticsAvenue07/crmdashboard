from datetime import datetime
from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.core.timezone import get_utc_now

# Use JSONB for Postgres, fallback to JSON
JsonType = JSON().with_variant(JSONB, "postgresql")

class Lead(Base):
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    telecrm_lead_id = Column(String, unique=True, nullable=False, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=True, index=True)
    created_on = Column(DateTime(timezone=True), nullable=False, index=True)
    name = Column(String, nullable=True, default="", index=True)
    phone = Column(String, nullable=True, default="", index=True)
    email = Column(String, nullable=True, default="", index=True)
    assignee = Column(String, nullable=True, default="", index=True)
    assignee_id = Column(Integer, ForeignKey("assignees.id", ondelete="SET NULL"), nullable=True, index=True)
    telecrm_assignee_id = Column(String, nullable=True, index=True)
    assignee_name = Column(String, nullable=True, index=True)
    assignee_raw_data = Column(JsonType, nullable=True)
    current_status = Column(String, nullable=False, default="Fresh Leads", index=True)
    telecrm_current_status_raw = Column(String, nullable=True)
    data_origin = Column(String, nullable=False, default="LIVE_TELECRM", index=True)
    current_status_changed_at = Column(DateTime(timezone=True), nullable=True)
    raw_data = Column(JsonType, nullable=True)
    organic_lead = Column(Boolean, nullable=True, default=False, index=True)
    organic_lead_raw = Column(String, nullable=True)
    organic_synced_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=get_utc_now, onupdate=get_utc_now, nullable=False)
    last_synced_at = Column(DateTime(timezone=True), nullable=True)

    campaign = relationship("Campaign", back_populates="leads")
    assignee_rel = relationship("Assignee", back_populates="leads")
    status_history = relationship("LeadStatusHistory", back_populates="lead", cascade="all, delete-orphan", order_by="LeadStatusHistory.status_changed_at.asc()")

    __table_args__ = (
        Index("ix_leads_campaign_created", "campaign_id", "created_on"),
        Index("ix_leads_campaign_status", "campaign_id", "current_status"),
        Index("ix_leads_campaign_assignee", "campaign_id", "assignee_id"),
        Index("ix_leads_campaign_assignee_status", "campaign_id", "assignee_id", "current_status"),
        Index("ix_leads_organic_created", "organic_lead", "created_on"),
        Index("ix_leads_organic_status", "organic_lead", "current_status"),
        Index("ix_leads_organic_origin", "organic_lead", "data_origin"),
        CheckConstraint("NOT organic_lead OR campaign_id IS NULL", name="ck_leads_organic_without_campaign"),
    )


