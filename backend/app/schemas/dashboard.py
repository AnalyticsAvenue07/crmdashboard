from datetime import date, datetime
from typing import Dict, List, Optional, Union
from pydantic import BaseModel

class DateRange(BaseModel):
    start_date: str
    end_date: str

class StatusCount(BaseModel):
    status: str
    count: int
    percentage: float

class DashboardSummaryResponse(BaseModel):
    campaign: str
    date_range: DateRange
    total_leads: int
    fresh_leads: int
    presentation_scheduled: int
    presentation_done: int
    call_not_picked: int
    call_back_later: int
    fee_pending: int
    future_prospect: int
    not_interested: int
    won: int = 0
    lost: int = 0
    wrong_number: int = 0
    
    # Conversion & Performance Rates
    presentation_completion_rate: float  # Presentation Done / (Presentation Scheduled + Presentation Done) or Presentation Done / Presentation Scheduled
    fee_pending_rate: float             # Fee Pending / Presentation Done
    not_interested_rate: float          # Not Interested / Total Leads
    contactability_rate: float          # (Total - Call Not Picked) / Total
    conversion_rate: float              # Presentation Done / Total Leads
    
    last_sync_at: Optional[str] = None
    data_as_of: str
    status_counts: Dict[str, int]
    data_origin_breakdown: Dict[str, int] = {}

class CurrentStatusItem(BaseModel):
    status: str
    count: int
    percentage: float

class CurrentStatusDistributionResponse(BaseModel):
    campaign: str
    total_leads: int
    data_origin_breakdown: Dict[str, int]
    distribution: List[CurrentStatusItem]
    status_counts: Dict[str, int]
    data_as_of: str

class StatusReconciliationItem(BaseModel):
    status: str
    telecrm_count: int
    db_count: int
    difference: int
    is_matched: bool = True

class ReconciliationResponse(BaseModel):
    campaign: str
    telecrm_reported_total: int
    db_total_unique_leads: int
    live_leads_count: int
    demo_leads_count: int
    test_leads_count: int
    status_distribution: Dict[str, int]
    raw_status_distribution: Dict[str, int]
    discrepancy: int
    is_reconciled: bool
    audit_status: str = "VARIANCE DETECTED"  # AUDIT VERIFIED, AUDIT WARNING, AUDIT FAILED
    reconciliation_detail: str
    status_reconciliation: List[StatusReconciliationItem] = []
    unknown_statuses_count: int = 0
    duplicate_leads_count: int = 0
    demo_records_excluded: int = 0
    last_sync_at: Optional[str] = None

class TrendDataPoint(BaseModel):
    date: str
    total: int
    statuses: Dict[str, int]

class StatusTrendResponse(BaseModel):
    trends: List[TrendDataPoint]

class TransitionItem(BaseModel):
    from_status: str
    to_status: str
    transition: str  # e.g. "Fresh Leads -> Presentation Done"
    count: int
    percentage: float

class StatusTransitionResponse(BaseModel):
    transitions: List[TransitionItem]
    total_transitions: int

class CohortRow(BaseModel):
    created_date: str
    new_leads: int
    fresh_leads: int
    presentation_scheduled: int
    presentation_done: int
    call_not_picked: int
    call_back_later: int
    fee_pending: int
    future_prospect: int
    not_interested: int
    conversion_rate: float

class CohortAnalysisResponse(BaseModel):
    cohorts: List[CohortRow]
    total_cohort_leads: int

class FunnelStage(BaseModel):
    stage: str
    count: int
    conversion_rate: float  # % of initial fresh or previous stage
    drop_off_rate: float

class FunnelResponse(BaseModel):
    core_stages: List[FunnelStage]
    lateral_dispositions: List[FunnelStage]
    total_leads: int

class DataIntegrityItem(BaseModel):
    date: str
    cumulative_created_leads: int
    status_sum: int
    is_valid: bool
    difference: int

class DataIntegrityResponse(BaseModel):
    is_fully_valid: bool
    total_days_checked: int
    days_with_issues: int
    integrity_details: List[DataIntegrityItem]
    missing_history_count: int
    low_confidence_count: int

class CohortMatrixCell(BaseModel):
    date: str  # YYYY-MM-DD
    count: int

class CohortMatrixRow(BaseModel):
    status: str
    cells: List[CohortMatrixCell]
    total_across_created_dates: int = 0
    percentage: float = 0.0

class CreatedOnCohortMatrixResponse(BaseModel):
    campaign: str
    start_date: str
    end_date: str
    dates: List[str]  # e.g. ["2026-09-02", "2026-09-03", ...]
    date_labels: List[str]  # e.g. ["Sep 2", "Sep 3", ...]
    rows: List[CohortMatrixRow]
    column_totals: List[int] = []
    grand_total: int
    unique_campaign_leads: int
    active_date_count: int = 0
    data_as_of: Optional[str] = None
    latest_sync_at: Optional[str] = None

class AssigneeStatusDistributionItem(BaseModel):
    status: str
    count: int
    percentage: float

class AssigneeSummaryItem(BaseModel):
    assignee_id: str
    id: Optional[int] = None
    telecrm_assignee_id: Optional[str] = None
    assignee_name: str
    total_leads: int
    percentage_of_campaign: float
    status_summary: Dict[str, int]
    created_leads: Dict[str, int]
    current_status_distribution: List[AssigneeStatusDistributionItem]

class AssigneeReconciliation(BaseModel):
    total_campaign_leads: int
    sum_assignee_leads: int
    assigned_leads: int
    unassigned_leads: int
    difference: int
    is_reconciled: bool

class AssigneeListResponse(BaseModel):
    campaign: str
    campaign_unique_leads: int
    total_assignees: int
    reconciliation: AssigneeReconciliation
    assignees: List[AssigneeSummaryItem]
    data_as_of: str

class AssigneeCohortCell(BaseModel):
    date: str
    count: int

class AssigneeCohortRow(BaseModel):
    status: str
    cells: List[AssigneeCohortCell]
    total: int
    percentage: float

class AssigneeCohortMatrix(BaseModel):
    dates: List[str]
    statuses: List[str]
    rows: List[AssigneeCohortRow]
    daily_totals: List[int]
    grand_total: int

class AssigneeCreatedOnItem(BaseModel):
    date: str
    count: int
    percentage: float

class AssigneeTransitionItem(BaseModel):
    from_status: str
    to_status: str
    count: int

class AssigneePerformanceMetrics(BaseModel):
    contactability_rate: float
    presentation_completion_rate: float
    fee_pending_rate: float
    win_rate: float
    conversion_rate: float
    metric_definitions: Dict[str, str]

class AssigneeDetailResponse(BaseModel):
    assignee_id: str
    id: Optional[int] = None
    telecrm_assignee_id: Optional[str] = None
    assignee_name: str
    campaign: str
    total_leads: int
    percentage_of_campaign: float
    status_summary: Dict[str, int]
    status_distribution: List[AssigneeStatusDistributionItem]
    created_on_distribution: List[AssigneeCreatedOnItem]
    cohort_matrix: AssigneeCohortMatrix
    transitions: List[AssigneeTransitionItem]
    performance_metrics: AssigneePerformanceMetrics
    data_as_of: str

