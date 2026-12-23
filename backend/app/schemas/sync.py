from datetime import datetime
from typing import Any, List, Optional
from pydantic import BaseModel

class SyncStatusResponse(BaseModel):
    status: str  # IDLE, SYNCING, COMPLETE, PARTIAL, FAILED
    sync_run_id: Optional[int] = None
    trigger_source: Optional[str] = None
    last_run_started_at: Optional[str] = None
    last_successful_sync_at: Optional[str] = None
    last_sync_duration_seconds: Optional[float] = None
    next_scheduled_sync_at: Optional[str] = None
    leads_fetched: int = 0
    workspace_fetched: int = 0
    campaign_matched: int = 0
    campaign_records: int = 0
    organic_records: int = 0
    organic_detected: int = 0
    organic_conflicts: int = 0
    organic_inserted: int = 0
    organic_updated: int = 0
    organic_skipped: int = 0
    organic_failed: int = 0
    records_processed: int = 0
    leads_inserted: int = 0
    leads_updated: int = 0
    records_failed: int = 0
    warnings: int = 0
    warning_details: Optional[Any] = None
    history_records_inserted: int = 0
    expected_leads: int = 0
    telecrm_total_count: int = 0
    missing_leads: int = 0
    duplicate_leads: int = 0
    sync_status_detail: Optional[str] = None
    error_count: int = 0
    error_message: Optional[str] = None

class SyncTriggerResponse(BaseModel):
    status: str
    message: str
    sync_run_id: Optional[int] = None
