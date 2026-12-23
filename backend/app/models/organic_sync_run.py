from datetime import datetime
from sqlalchemy import Column, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from app.core.database import Base
from app.core.timezone import get_utc_now

JsonType = JSON().with_variant(JSONB, "postgresql")

class OrganicSyncRun(Base):
    __tablename__ = "organic_sync_runs"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    started_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String, nullable=False, default="RUNNING")  # RUNNING, COMPLETE, PARTIAL, FAILED
    records_fetched = Column(Integer, default=0, nullable=False)
    unique_records = Column(Integer, default=0, nullable=False)
    records_inserted = Column(Integer, default=0, nullable=False)
    records_updated = Column(Integer, default=0, nullable=False)
    records_missing = Column(Integer, default=0, nullable=False)
    duplicate_records = Column(Integer, default=0, nullable=False)
    organic_detected = Column(Integer, default=0, nullable=False)
    organic_conflicts = Column(Integer, default=0, nullable=False)
    organic_inserted = Column(Integer, default=0, nullable=False)
    organic_updated = Column(Integer, default=0, nullable=False)
    organic_skipped = Column(Integer, default=0, nullable=False)
    organic_failed = Column(Integer, default=0, nullable=False)
    warning_details = Column(JsonType, nullable=True)
    sync_duration_seconds = Column(Float, nullable=True)
    telecrm_total_count = Column(Integer, default=0, nullable=False)
    last_successful_sync = Column(DateTime(timezone=True), nullable=True)
    error_count = Column(Integer, default=0, nullable=False)
    error_message = Column(Text, nullable=True)
    sync_status_detail = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    def __init__(self, **kwargs):
        kwargs.setdefault("records_fetched", 0)
        kwargs.setdefault("unique_records", 0)
        kwargs.setdefault("records_inserted", 0)
        kwargs.setdefault("records_updated", 0)
        kwargs.setdefault("records_missing", 0)
        kwargs.setdefault("duplicate_records", 0)
        kwargs.setdefault("organic_detected", 0)
        kwargs.setdefault("organic_conflicts", 0)
        kwargs.setdefault("organic_inserted", 0)
        kwargs.setdefault("organic_updated", 0)
        kwargs.setdefault("organic_skipped", 0)
        kwargs.setdefault("organic_failed", 0)
        kwargs.setdefault("telecrm_total_count", 0)
        kwargs.setdefault("error_count", 0)
        kwargs.setdefault("status", "RUNNING")
        super().__init__(**kwargs)
