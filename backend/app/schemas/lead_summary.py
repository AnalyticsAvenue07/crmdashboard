"""Pydantic v2 schemas for Lead Summary & Stage Transition Intelligence APIs."""
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class DurationMetric(BaseModel):
    seconds: float
    elapsed_days: float
    calendar_days: Optional[int] = None
    human_readable: Optional[str] = None
    display: str
    from_at: Optional[str] = None
    to_at: Optional[str] = None
    from_event_id: Optional[str] = None
    to_event_id: Optional[str] = None
    from_source: Optional[str] = None
    note: Optional[str] = None


class DurationAggregate(BaseModel):
    metric_key: str
    label: str
    sample_size: int
    average_seconds: Optional[float] = None
    average_days: Optional[float] = None
    average_display: Optional[str] = None
    median_seconds: Optional[float] = None
    median_days: Optional[float] = None
    median_display: Optional[str] = None


class LeadSummaryStatsResponse(BaseModel):
    total_leads: int
    verified_timeline_leads: int
    complete_history_leads: int
    partial_history_leads: int
    mismatch_leads: int
    no_transitions_recorded_leads: int
    unavailable_history_leads: int
    not_synced_leads: int
    out_of_order_leads: int
    coverage_percentage: float
    campaigns_covered: int
    total_status_events: int
    fresh_leads: int
    presentation_scheduled: int
    presentation_done: int
    fee_pending: int
    won: int
    lost: int
    status_counts: Dict[str, int]
    duration_aggregates: List[DurationAggregate]
    last_successful_sync_at: Optional[str] = None
    sync_status: str


class LeadSummaryItem(BaseModel):
    id: int
    enterprise_id: str
    telecrm_lead_id: str
    local_lead_id: Optional[int] = None
    name: str
    email: str
    phone: str
    campaign_key: str
    campaign_name: str
    campaign_source_type: str
    lead_source: str
    is_organic_lead: bool
    assignee_identifier: str
    assignee_name: str
    sub_assignee: Optional[str] = None
    current_status: str
    current_status_raw: Optional[str] = None
    current_stage: Optional[str] = None

    original_created_at: Optional[datetime] = None
    original_created_at_ist: Optional[str] = None
    fresh_lead_at: Optional[datetime] = None
    fresh_lead_at_ist: Optional[str] = None
    fresh_lead_timestamp_source: str
    fresh_lead_count: int = 0
    pres_scheduled_at: Optional[datetime] = None
    pres_scheduled_at_ist: Optional[str] = None
    pres_scheduled_count: int = 0
    pres_done_at: Optional[datetime] = None
    pres_done_at_ist: Optional[str] = None
    pres_done_count: int = 0
    fee_pending_at: Optional[datetime] = None
    fee_pending_at_ist: Optional[str] = None
    fee_pending_count: int = 0
    won_at: Optional[datetime] = None
    won_at_ist: Optional[str] = None
    won_count: int = 0
    lost_at: Optional[datetime] = None
    lost_at_ist: Optional[str] = None
    lost_count: int = 0

    dur_fresh_to_pres_sched: Optional[DurationMetric] = None
    dur_fresh_to_pres_done: Optional[DurationMetric] = None
    dur_pres_sched_to_done: Optional[DurationMetric] = None
    dur_pres_done_to_fee_pending: Optional[DurationMetric] = None
    dur_pres_sched_to_fee_pending: Optional[DurationMetric] = None
    dur_fee_pending_to_won: Optional[DurationMetric] = None
    dur_created_to_won: Optional[DurationMetric] = None

    total_status_events: int
    history_sync_status: str
    history_completeness: str
    status_mismatch: bool
    out_of_order_flag: bool
    sequence_gap_flag: bool
    last_history_synced_at: Optional[datetime] = None
    last_history_synced_at_ist: Optional[str] = None


class PaginatedLeadSummaryResponse(BaseModel):
    items: List[LeadSummaryItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class LifecycleTimelineEventItem(BaseModel):
    id: int
    telecrm_event_id: Optional[str] = None
    event_category: str
    previous_status: Optional[str] = None
    previous_status_raw: Optional[str] = None
    new_status: str
    new_status_raw: Optional[str] = None
    event_timestamp: datetime
    event_date_ist: str
    event_time_ist: str
    event_timestamp_ist: str
    source_timezone: str
    timestamp_verified: bool
    duration_since_previous: Optional[DurationMetric] = None
    actor_id: Optional[str] = None
    actor_name: Optional[str] = None
    actor_note: Optional[str] = None
    is_bulk_edit: bool = False
    event_source: str
    is_repeated_target: bool = False
    occurrence_number: int = 1
    is_conversion_milestone: bool = False
    synchronized_at_ist: str


class RelatedCommunicationItem(BaseModel):
    id: int
    channel: str
    direction: str
    status: str
    subject: Optional[str] = None
    body_preview: Optional[str] = None
    timestamp_ist: str


class LeadLifecycleTimelineResponse(BaseModel):
    lead: LeadSummaryItem
    campaigns: List[Dict[str, Any]]
    events: List[LifecycleTimelineEventItem]
    milestones: Dict[str, Any]
    quality_notes: List[str]
    mismatch_detail: Optional[str] = None
    history_error: Optional[str] = None
    actor_resolution_note: str
    communications: List[RelatedCommunicationItem] = []


class OtherActivityItem(BaseModel):
    event_id: Optional[str] = None
    type: str
    creation_timestamp_ms: Optional[int] = None
    timestamp_ist: Optional[str] = None
    actor_id: Optional[str] = None
    summary: str


class OtherActivitiesResponse(BaseModel):
    telecrm_lead_id: str
    total_provider_actions: int
    items: List[OtherActivityItem]
    note: str
    error: Optional[str] = None


class AssigneeDurationRow(BaseModel):
    assignee_identifier: str
    assignee_name: str
    total_leads: int
    active_leads: int
    won_leads: int
    lost_leads: int
    won_conversion_rate: float
    complete_timelines: int
    incomplete_or_pending_timelines: int
    avg_fresh_to_pres_sched_days: Optional[float] = None
    n_fresh_to_pres_sched: int = 0
    avg_pres_sched_to_done_days: Optional[float] = None
    n_pres_sched_to_done: int = 0
    avg_pres_done_to_fee_pending_days: Optional[float] = None
    n_pres_done_to_fee_pending: int = 0
    avg_fee_pending_to_won_days: Optional[float] = None
    n_fee_pending_to_won: int = 0
    avg_created_to_won_days: Optional[float] = None
    n_created_to_won: int = 0


class LeadSummaryAssigneeResponse(BaseModel):
    total_leads: int
    assignees: List[AssigneeDurationRow]
    methodology_note: str


class FilterOptionItem(BaseModel):
    value: str
    label: str
    count: int
    source_type: Optional[str] = None


class LeadSummaryFiltersResponse(BaseModel):
    campaigns: List[FilterOptionItem]
    assignees: List[FilterOptionItem]
    statuses: List[FilterOptionItem]
    completeness_options: List[FilterOptionItem]


class CampaignSyncStateItem(BaseModel):
    campaign_key: str
    campaign_name: str
    source_type: str
    sync_status: str
    leads_total: int
    leads_processed: int
    leads_with_events: int
    leads_complete: int
    leads_partial: int
    leads_unavailable: int
    events_stored: int
    last_successful_activity_sync_at_ist: Optional[str] = None
    last_error: Optional[str] = None


class LifecycleSyncStatusResponse(BaseModel):
    status: str  # IDLE, RUNNING, COMPLETE, PARTIAL, FAILED
    is_running: bool
    sync_mode: Optional[str] = None
    phase: Optional[str] = None
    last_attempted_sync_at_ist: Optional[str] = None
    last_successful_sync_at_ist: Optional[str] = None
    next_scheduled_sync_at_ist: Optional[str] = None
    expected_workspace_total: int = 0
    leads_total_stored: int = 0
    campaigns_completed: int = 0
    campaigns_total: int = 0
    leads_processed: int = 0
    events_stored: int = 0
    duplicate_events_ignored: int = 0
    history_requests_failed: int = 0
    pending_leads: int = 0
    failed_leads: int = 0
    complete_history_leads: int = 0
    partial_history_leads: int = 0
    mismatch_leads: int = 0
    no_transitions_recorded_leads: int = 0
    unavailable_history_leads: int = 0
    overall_coverage_pct: float = 0.0
    last_error: Optional[str] = None
    detail_message: Optional[str] = None
    api_capabilities_note: str
    campaigns: List[CampaignSyncStateItem] = []


class LifecycleSyncTriggerResponse(BaseModel):
    status: str
    message: str
    mode: str
