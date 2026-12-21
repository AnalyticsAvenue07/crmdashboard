from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB, "postgresql")

class LeadStatusHistory(Base):
    __tablename__ = "lead_status_history"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=True, index=True)
    telecrm_event_id = Column(String, nullable=True, index=True)
    previous_status = Column(String, nullable=True)
    new_status = Column(String, nullable=False, index=True)
    status_changed_at = Column(DateTime(timezone=True), nullable=False, index=True)
    source = Column(String, nullable=False, default="telecrm_sync")
    history_confidence = Column(String, nullable=False, default="HIGH")  # HIGH or LOW
    raw_event = Column(JsonType, nullable=True)
    event_hash = Column(String(64), unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    lead = relationship("Lead", back_populates="status_history")

    __table_args__ = (
        Index("ix_history_lead_timestamp", "lead_id", "status_changed_at"),
        Index("ix_history_campaign_timestamp", "campaign_id", "status_changed_at"),
    )
