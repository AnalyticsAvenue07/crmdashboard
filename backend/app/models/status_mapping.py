from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Integer, String
from app.core.database import Base
from app.core.timezone import get_utc_now

class StatusMapping(Base):
    __tablename__ = "status_mappings"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    source_status = Column(String, unique=True, nullable=False, index=True)
    canonical_status = Column(String, nullable=False, index=True)
    active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=get_utc_now, onupdate=get_utc_now, nullable=False)
