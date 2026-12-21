from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB, "postgresql")

class Campaign(Base):
    __tablename__ = "campaigns"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, nullable=False, index=True)
    telecrm_campaign_id = Column(String, unique=True, nullable=True, index=True)
    source = Column(String, nullable=True, default="Facebook")
    platform = Column(String, nullable=True, default="Facebook")
    active = Column(Boolean, default=True, nullable=False)
    first_seen_at = Column(DateTime(timezone=True), nullable=True, default=get_utc_now)
    last_seen_at = Column(DateTime(timezone=True), nullable=True, default=get_utc_now)
    raw_data = Column(JsonType, nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=get_utc_now, onupdate=get_utc_now, nullable=False)

    leads = relationship("Lead", back_populates="campaign", cascade="all, delete-orphan")

    @property
    def campaign_name(self) -> str:
        return self.name

