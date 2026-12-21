from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB, "postgresql")

class Assignee(Base):
    __tablename__ = "assignees"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    telecrm_assignee_id = Column(String, unique=True, nullable=False, index=True)
    name = Column(String, nullable=False, index=True)
    email = Column(String, nullable=True, index=True)
    active = Column(Boolean, default=True, nullable=False)
    raw_data = Column(JsonType, nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=get_utc_now, onupdate=get_utc_now, nullable=False)

    leads = relationship("Lead", back_populates="assignee_rel")
