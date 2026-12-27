export interface DurationMetric {
  seconds: number;
  elapsed_days: number;
  calendar_days?: number | null;
  human_readable?: string | null;
  display: string;
  from_at?: string | null;
  to_at?: string | null;
  from_event_id?: string | null;
  to_event_id?: string | null;
  from_source?: string | null;
  note?: string | null;
}

export interface DurationAggregate {
  metric_key: string;
  label: string;
  sample_size: number;
  average_seconds?: number | null;
  average_days?: number | null;
  average_display?: string | null;
  median_seconds?: number | null;
  median_days?: number | null;
  median_display?: string | null;
}

export interface LeadSummaryStats {
  total_leads: number;
  verified_timeline_leads: number;
  complete_history_leads: number;
  partial_history_leads: number;
  mismatch_leads: number;
  no_transitions_recorded_leads: number;
  unavailable_history_leads: number;
  not_synced_leads: number;
  out_of_order_leads: number;
  coverage_percentage: number;
  campaigns_covered: number;
  total_status_events: number;
  fresh_leads: number;
  presentation_scheduled: number;
  presentation_done: number;
  fee_pending: number;
  won: number;
  lost: number;
  status_counts: Record<string, number>;
  duration_aggregates: DurationAggregate[];
  last_successful_sync_at?: string | null;
  sync_status: string;
}

export interface LeadSummaryItem {
  id: number;
  enterprise_id: string;
  telecrm_lead_id: string;
  local_lead_id?: number | null;
  name: string;
  email: string;
  phone: string;
  campaign_key: string;
  campaign_name: string;
  campaign_source_type: string;
  lead_source: string;
  is_organic_lead: boolean;
  assignee_identifier: string;
  assignee_name: string;
  sub_assignee?: string | null;
  current_status: string;
  current_status_raw?: string | null;
  current_stage?: string | null;

  original_created_at?: string | null;
  original_created_at_ist?: string | null;
  fresh_lead_at?: string | null;
  fresh_lead_at_ist?: string | null;
  fresh_lead_timestamp_source: string;
  fresh_lead_count: number;
  pres_scheduled_at?: string | null;
  pres_scheduled_at_ist?: string | null;
  pres_scheduled_count: number;
  pres_done_at?: string | null;
  pres_done_at_ist?: string | null;
  pres_done_count: number;
  fee_pending_at?: string | null;
  fee_pending_at_ist?: string | null;
  fee_pending_count: number;
  won_at?: string | null;
  won_at_ist?: string | null;
  won_count: number;
  lost_at?: string | null;
  lost_at_ist?: string | null;
  lost_count: number;

  dur_fresh_to_pres_sched?: DurationMetric | null;
  dur_fresh_to_pres_done?: DurationMetric | null;
  dur_pres_sched_to_done?: DurationMetric | null;
  dur_pres_done_to_fee_pending?: DurationMetric | null;
  dur_pres_sched_to_fee_pending?: DurationMetric | null;
  dur_fee_pending_to_won?: DurationMetric | null;
  dur_created_to_won?: DurationMetric | null;

  total_status_events: number;
  history_sync_status: string;
  history_completeness: string;
  status_mismatch: boolean;
  out_of_order_flag: boolean;
  sequence_gap_flag: boolean;
  last_history_synced_at?: string | null;
  last_history_synced_at_ist?: string | null;
}

export interface PaginatedLeadSummary {
  items: LeadSummaryItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface LifecycleTimelineEvent {
  id: number;
  telecrm_event_id?: string | null;
  event_category: string;
  previous_status?: string | null;
  previous_status_raw?: string | null;
  new_status: string;
  new_status_raw?: string | null;
  event_timestamp: string;
  event_date_ist: string;
  event_time_ist: string;
  event_timestamp_ist: string;
  source_timezone: string;
  timestamp_verified: boolean;
  duration_since_previous?: DurationMetric | null;
  actor_id?: string | null;
  actor_name?: string | null;
  actor_note?: string | null;
  is_bulk_edit: boolean;
  event_source: string;
  is_repeated_target: boolean;
  occurrence_number: number;
  is_conversion_milestone: boolean;
  synchronized_at_ist: string;
}

export interface RelatedCommunication {
  id: number;
  channel: string;
  direction: string;
  status: string;
  subject?: string | null;
  body_preview?: string | null;
  timestamp_ist: string;
}

export interface LeadLifecycleTimelineResponse {
  lead: LeadSummaryItem;
  campaigns: Array<{
    campaign_key: string;
    campaign_name: string;
    platform?: string | null;
    source?: string | null;
    is_primary: boolean;
    first_seen_at_ist?: string | null;
    last_seen_at_ist?: string | null;
  }>;
  events: LifecycleTimelineEvent[];
  milestones: Record<string, any>;
  quality_notes: string[];
  mismatch_detail?: string | null;
  history_error?: string | null;
  actor_resolution_note: string;
  communications: RelatedCommunication[];
}

export interface OtherActivityItem {
  event_id?: string | null;
  type: string;
  creation_timestamp_ms?: number | null;
  timestamp_ist?: string | null;
  actor_id?: string | null;
  summary: string;
}

export interface OtherActivitiesResponse {
  telecrm_lead_id: string;
  total_provider_actions: number;
  items: OtherActivityItem[];
  note: string;
  error?: string | null;
}

export interface AssigneeDurationRow {
  assignee_identifier: string;
  assignee_name: string;
  total_leads: number;
  active_leads: number;
  won_leads: number;
  lost_leads: number;
  won_conversion_rate: number;
  complete_timelines: number;
  incomplete_or_pending_timelines: number;
  avg_fresh_to_pres_sched_days?: number | null;
  n_fresh_to_pres_sched: number;
  avg_pres_sched_to_done_days?: number | null;
  n_pres_sched_to_done: number;
  avg_pres_done_to_fee_pending_days?: number | null;
  n_pres_done_to_fee_pending: number;
  avg_fee_pending_to_won_days?: number | null;
  n_fee_pending_to_won: number;
  avg_created_to_won_days?: number | null;
  n_created_to_won: number;
}

export interface LeadSummaryAssigneeResponse {
  total_leads: number;
  assignees: AssigneeDurationRow[];
  methodology_note: string;
}

export interface FilterOptionItem {
  value: string;
  label: string;
  count: number;
  source_type?: string | null;
}

export interface LeadSummaryFiltersResponse {
  campaigns: FilterOptionItem[];
  assignees: FilterOptionItem[];
  statuses: FilterOptionItem[];
  completeness_options: FilterOptionItem[];
}

export interface CampaignSyncStateItem {
  campaign_key: string;
  campaign_name: string;
  source_type: string;
  sync_status: string;
  leads_total: number;
  leads_processed: number;
  leads_with_events: number;
  leads_complete: number;
  leads_partial: number;
  leads_unavailable: number;
  events_stored: number;
  last_successful_activity_sync_at_ist?: string | null;
  last_error?: string | null;
}

export interface LifecycleSyncStatusResponse {
  status: string;
  is_running: boolean;
  sync_mode?: string | null;
  phase?: string | null;
  last_attempted_sync_at_ist?: string | null;
  last_successful_sync_at_ist?: string | null;
  next_scheduled_sync_at_ist?: string | null;
  expected_workspace_total: number;
  leads_total_stored: number;
  campaigns_completed: number;
  campaigns_total: number;
  leads_processed: number;
  events_stored: number;
  duplicate_events_ignored: number;
  history_requests_failed: number;
  pending_leads: number;
  failed_leads: number;
  complete_history_leads: number;
  partial_history_leads: number;
  mismatch_leads: number;
  no_transitions_recorded_leads: number;
  unavailable_history_leads: number;
  overall_coverage_pct: number;
  last_error?: string | null;
  detail_message?: string | null;
  api_capabilities_note: string;
  campaigns: CampaignSyncStateItem[];
}

export interface LeadSummaryQueryFilters {
  campaignKey?: string;
  assignee?: string;
  currentStatus?: string;
  completeness?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}
