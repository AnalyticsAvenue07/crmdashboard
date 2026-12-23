from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict

class OrganicDateRange(BaseModel):
    start_date: str
    end_date: str

class OrganicStatusItem(BaseModel):
    status: str
    count: int
    percentage: float

class OrganicSummaryResponse(BaseModel):
    title: str = "ORGANIC LEADS INTELLIGENCE"
    subtitle: str = "Live TeleCRM leads where Organic Lead is enabled."
    total_organic_leads: int
    unique_organic_leads: int
    date_range: OrganicDateRange
    status_counts: Dict[str, int]
    status_distribution: List[OrganicStatusItem]
    conversion_rate: float
    last_sync_at: Optional[str] = None
    data_as_of: str
    data_origin_breakdown: Dict[str, int] = {}
    dual_scope_leads_count: int = 0
    dual_scope_warning: Optional[str] = None

class OrganicStatusDistributionResponse(BaseModel):
    total_leads: int
    distribution: List[OrganicStatusItem]
    status_counts: Dict[str, int]
    data_as_of: str

class OrganicCohortMatrixCell(BaseModel):
    date: str  # YYYY-MM-DD
    count: int

class OrganicCohortMatrixRow(BaseModel):
    status: str
    cells: List[OrganicCohortMatrixCell]
    total: int
    percentage: float

class OrganicCohortCreatedTrendPoint(BaseModel):
    date: str
    date_label: str
    count: int

class OrganicCohortMatrixResponse(BaseModel):
    start_date: str
    end_date: str
    dates: List[str]
    date_labels: List[str]
    rows: List[OrganicCohortMatrixRow]
    column_totals: List[int]
    grand_total: int
    unique_organic_leads: int
    active_date_count: int = 0
    created_over_time: List[OrganicCohortCreatedTrendPoint] = []
    data_as_of: str
    latest_sync_at: Optional[str] = None

class OrganicStatusReconciliationItem(BaseModel):
    status: str
    telecrm_count: int
    db_count: int
    difference: int
    is_matched: bool

class OrganicReconciliationResponse(BaseModel):
    telecrm_organic_leads: int
    local_organic_leads: int
    difference: int
    is_reconciled: bool
    audit_status: str  # AUDIT VERIFIED, AUDIT WARNING, AUDIT FAILED
    reconciliation_detail: str
    status_comparison: List[OrganicStatusReconciliationItem] = []
    dual_scope_leads_count: int = 0
    dual_scope_leads: List[str] = []
    dual_scope_warning: Optional[str] = None
    records_fetched: int = 0
    unique_records: int = 0
    duplicate_records: int = 0
    missing_records: int = 0
    organic_detected: int = 0
    organic_conflicts: int = 0
    organic_inserted: int = 0
    organic_updated: int = 0
    organic_skipped: int = 0
    organic_failed: int = 0
    sync_status: Optional[str] = None
    unmapped_statuses_count: int = 0
    last_sync_at: Optional[str] = None
    sync_duration_seconds: Optional[float] = None

class OrganicLeadTimelineItem(BaseModel):
    status: str
    previous_status: Optional[str] = None
    status_changed_at: datetime
    status_changed_at_ist: str
    source: str
    history_confidence: str

class OrganicLeadListItem(BaseModel):
    id: int
    telecrm_lead_id: str
    name: str
    phone: str
    email: str
    assignee: str
    assignee_name: Optional[str] = None
    current_status: str
    telecrm_current_status_raw: Optional[str] = None
    created_on: datetime
    created_on_ist: str
    created_on_date: str
    days_in_current_status: int
    age_days: int
    organic_lead: bool = True
    organic_lead_raw: Optional[str] = "Yes"
    campaign_name: Optional[str] = None
    data_origin: str = "LIVE_TELECRM"

    model_config = ConfigDict(from_attributes=True)

class OrganicLeadDetailResponse(OrganicLeadListItem):
    current_status_changed_at: Optional[datetime] = None
    current_status_changed_at_ist: Optional[str] = None
    timeline: List[OrganicLeadTimelineItem] = []
    raw_data: Optional[Dict[str, Any]] = None

class PaginatedOrganicLeadsResponse(BaseModel):
    items: List[OrganicLeadListItem]
    total: int
    page: int
    page_size: int
    total_pages: int

class OrganicSyncStatusResponse(BaseModel):
    status: str  # IDLE, SYNCING, COMPLETE, PARTIAL, FAILED
    last_run_started_at: Optional[str] = None
    last_successful_sync_at: Optional[str] = None
    last_sync_duration_seconds: Optional[float] = None
    next_scheduled_sync_at: Optional[str] = None
    records_fetched: int = 0
    unique_records: int = 0
    records_inserted: int = 0
    records_updated: int = 0
    records_missing: int = 0
    duplicate_records: int = 0
    organic_detected: int = 0
    organic_conflicts: int = 0
    organic_inserted: int = 0
    organic_updated: int = 0
    organic_skipped: int = 0
    organic_failed: int = 0
    warning_details: Optional[Any] = None
    telecrm_total_count: int = 0
    sync_status_detail: Optional[str] = None
    error_count: int = 0
    error_message: Optional[str] = None
