export interface Campaign {
  id: number;
  name: string;
  campaign_name?: string;
  telecrm_campaign_id: string;
  platform?: string;
  source?: string;
  active: boolean;
  lead_count?: number;
  earliest_lead_date?: string | null;
  latest_lead_date?: string | null;
  first_seen_at?: string | null;
  last_seen_at?: string | null;
  last_synced_at?: string | null;
  is_new?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CampaignListResponse {
  campaigns: Campaign[];
  total: number;
  selected_campaign_id?: string;
}


export interface DashboardSummary {
  campaign: string;
  date_range: {
    start_date: string;
    end_date: string;
  };
  total_leads: number;
  fresh_leads: number;
  presentation_scheduled: number;
  presentation_done: number;
  call_not_picked: number;
  call_back_later: number;
  fee_pending: number;
  future_prospect: number;
  not_interested: number;
  won?: number;
  lost?: number;
  wrong_number?: number;
  presentation_completion_rate: number;
  fee_pending_rate: number;
  not_interested_rate: number;
  contactability_rate: number;
  conversion_rate: number;
  last_sync_at?: string;
  data_as_of: string;
  status_counts: Record<string, number>;
  data_origin_breakdown?: Record<string, number>;
}

export interface CurrentStatusItem {
  status: string;
  count: number;
  percentage: number;
}

export interface CurrentStatusDistribution {
  campaign: string;
  total_leads: number;
  data_origin_breakdown: Record<string, number>;
  distribution: CurrentStatusItem[];
  status_counts: Record<string, number>;
  data_as_of: string;
}

export interface StatusReconciliationItem {
  status: string;
  telecrm_count: number;
  db_count: number;
  difference: number;
  is_matched: boolean;
}

export interface ReconciliationSummary {
  campaign: string;
  telecrm_reported_total: number;
  db_total_unique_leads: number;
  live_leads_count: number;
  demo_leads_count: number;
  test_leads_count: number;
  status_distribution: Record<string, number>;
  raw_status_distribution: Record<string, number>;
  discrepancy: number;
  is_reconciled: boolean;
  reconciliation_detail: string;
  last_sync_at?: string;
  audit_status?: string;
  status_reconciliation?: StatusReconciliationItem[];
  unknown_statuses_count?: number;
  duplicate_leads_count?: number;
  demo_records_excluded?: number;
}

export interface CohortMatrixCell {
  date: string;
  count: number;
}

export interface CohortMatrixRow {
  status: string;
  cells: CohortMatrixCell[];
  total_across_created_dates: number;
  percentage: number;
}

export interface CreatedOnCohortMatrix {
  campaign: string;
  start_date: string;
  end_date: string;
  dates: string[];
  date_labels: string[];
  rows: CohortMatrixRow[];
  column_totals: number[];
  grand_total: number;
  unique_campaign_leads: number;
  active_date_count?: number;
  data_as_of?: string;
  latest_sync_at?: string;
}

export interface TrendDataPoint {
  date: string;
  total: number;
  statuses: Record<string, number>;
}

export interface StatusTrendResponse {
  trends: TrendDataPoint[];
}

export interface TransitionItem {
  from_status: string;
  to_status: string;
  transition: string;
  count: number;
  percentage: number;
}

export interface StatusTransitionResponse {
  transitions: TransitionItem[];
  total_transitions: number;
}

export interface CohortRow {
  created_date: string;
  new_leads: number;
  fresh_leads: number;
  presentation_scheduled: number;
  presentation_done: number;
  call_not_picked: number;
  call_back_later: number;
  fee_pending: number;
  future_prospect: number;
  not_interested: number;
  conversion_rate: number;
}

export interface CohortAnalysisResponse {
  cohorts: CohortRow[];
  total_cohort_leads: number;
}

export interface FunnelStage {
  stage: string;
  count: number;
  conversion_rate: number;
  drop_off_rate: number;
}

export interface FunnelResponse {
  core_stages: FunnelStage[];
  lateral_dispositions: FunnelStage[];
  total_leads: number;
}

export interface DataIntegrityItem {
  date: string;
  cumulative_created_leads: number;
  status_sum: number;
  is_valid: boolean;
  difference: number;
}

export interface DataIntegrityResponse {
  is_fully_valid: boolean;
  total_days_checked: number;
  days_with_issues: number;
  integrity_details: DataIntegrityItem[];
  missing_history_count: number;
  low_confidence_count: number;
}

export interface SyncStatus {
  status: string;
  sync_run_id?: number;
  trigger_source?: string;
  last_run_started_at?: string;
  last_successful_sync_at?: string;
  last_sync_duration_seconds?: number;
  next_scheduled_sync_at?: string;
  leads_fetched: number;
  workspace_fetched?: number;
  campaign_matched?: number;
  campaign_records?: number;
  organic_records?: number;
  organic_detected?: number;
  organic_conflicts?: number;
  organic_inserted?: number;
  organic_updated?: number;
  organic_skipped?: number;
  organic_failed?: number;
  records_processed?: number;
  leads_inserted: number;
  leads_updated: number;
  records_failed?: number;
  warnings?: number;
  warning_details?: Array<{ lead_id?: string; type?: string; detail?: string }>;
  history_records_inserted: number;
  expected_leads: number;
  telecrm_total_count?: number;
  missing_leads: number;
  duplicate_leads: number;
  sync_status_detail?: string;
  error_count: number;
  error_message?: string;
}

export interface LeadTimelineItem {
  status: string;
  previous_status?: string;
  status_changed_at: string;
  status_changed_at_ist: string;
  source: string;
  history_confidence: string;
  telecrm_event_id?: string;
}

export interface LeadListItem {
  id: number;
  telecrm_lead_id: string;
  name: string;
  phone: string;
  email: string;
  assignee: string;
  assignee_name?: string;
  telecrm_assignee_id?: string;
  assignee_id?: number;
  current_status: string;
  created_on: string;
  created_on_ist: string;
  days_in_current_status: number;
  age_days: number;
}

export interface LeadDetail extends LeadListItem {
  current_status_changed_at?: string;
  current_status_changed_at_ist?: string;
  campaign_name: string;
  timeline: LeadTimelineItem[];
  raw_data?: Record<string, any>;
}

export interface PaginatedLeads {
  items: LeadListItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AssigneeStatusDistributionItem {
  status: string;
  count: number;
  percentage: number;
}

export interface AssigneeSummaryItem {
  assignee_id: string;
  id?: number | null;
  telecrm_assignee_id?: string | null;
  assignee_name: string;
  total_leads: number;
  percentage_of_campaign: number;
  status_summary: Record<string, number>;
  created_leads: Record<string, number>;
  current_status_distribution: AssigneeStatusDistributionItem[];
}

export interface AssigneeReconciliation {
  total_campaign_leads: number;
  sum_assignee_leads: number;
  assigned_leads: number;
  unassigned_leads: number;
  difference: number;
  is_reconciled: boolean;
}

export interface AssigneeListResponse {
  campaign: string;
  campaign_unique_leads: number;
  total_assignees: number;
  reconciliation: AssigneeReconciliation;
  assignees: AssigneeSummaryItem[];
  data_as_of: string;
}

export interface AssigneeCohortCell {
  date: string;
  count: number;
}

export interface AssigneeCohortRow {
  status: string;
  cells: AssigneeCohortCell[];
  total: number;
  percentage: number;
}

export interface AssigneeCohortMatrix {
  dates: string[];
  statuses: string[];
  rows: AssigneeCohortRow[];
  daily_totals: number[];
  grand_total: number;
}

export interface AssigneeCreatedOnItem {
  date: string;
  count: number;
  percentage: number;
}

export interface AssigneeTransitionItem {
  from_status: string;
  to_status: string;
  count: number;
}

export interface AssigneePerformanceMetrics {
  contactability_rate: number;
  presentation_completion_rate: number;
  fee_pending_rate: number;
  win_rate: number;
  conversion_rate: number;
  metric_definitions: Record<string, string>;
}

export interface AssigneeDetailResponse {
  assignee_id: string;
  id?: number | null;
  telecrm_assignee_id?: string | null;
  assignee_name: string;
  campaign: string;
  total_leads: number;
  percentage_of_campaign: number;
  status_summary: Record<string, number>;
  status_distribution: AssigneeStatusDistributionItem[];
  created_on_distribution: AssigneeCreatedOnItem[];
  cohort_matrix: AssigneeCohortMatrix;
  transitions: AssigneeTransitionItem[];
  performance_metrics: AssigneePerformanceMetrics;
  data_as_of: string;
}

// ----------------------------------------------------
// ORGANIC LEADS INTELLIGENCE TYPES
// ----------------------------------------------------

export interface OrganicStatusItem {
  status: string;
  count: number;
  percentage: number;
}

export interface OrganicSummary {
  title: string;
  subtitle: string;
  total_organic_leads: number;
  unique_organic_leads: number;
  date_range: {
    start_date: string;
    end_date: string;
  };
  status_counts: Record<string, number>;
  status_distribution: OrganicStatusItem[];
  conversion_rate: number;
  last_sync_at?: string | null;
  data_as_of: string;
  data_origin_breakdown: Record<string, number>;
  dual_scope_leads_count: number;
  dual_scope_warning?: string | null;
}

export interface OrganicStatusDistribution {
  total_leads: number;
  distribution: OrganicStatusItem[];
  status_counts: Record<string, number>;
  data_as_of: string;
}

export interface OrganicCohortMatrixCell {
  date: string;
  count: number;
}

export interface OrganicCohortMatrixRow {
  status: string;
  cells: OrganicCohortMatrixCell[];
  total: number;
  percentage: number;
}

export interface OrganicCohortCreatedTrendPoint {
  date: string;
  date_label: string;
  count: number;
}

export interface OrganicCohortMatrix {
  start_date: string;
  end_date: string;
  dates: string[];
  date_labels: string[];
  rows: OrganicCohortMatrixRow[];
  column_totals: number[];
  grand_total: number;
  unique_organic_leads: number;
  active_date_count?: number;
  created_over_time: OrganicCohortCreatedTrendPoint[];
  data_as_of: string;
  latest_sync_at?: string | null;
}

export interface OrganicStatusReconciliationItem {
  status: string;
  telecrm_count: number;
  db_count: number;
  difference: number;
  is_matched: boolean;
}

export interface OrganicReconciliation {
  telecrm_organic_leads: number;
  local_organic_leads: number;
  difference: number;
  is_reconciled: boolean;
  audit_status: string;
  reconciliation_detail: string;
  status_comparison: OrganicStatusReconciliationItem[];
  dual_scope_leads_count: number;
  dual_scope_leads: string[];
  dual_scope_warning?: string | null;
  records_fetched: number;
  unique_records: number;
  duplicate_records: number;
  missing_records: number;
  organic_detected?: number;
  organic_conflicts?: number;
  organic_inserted?: number;
  organic_updated?: number;
  organic_skipped?: number;
  organic_failed?: number;
  sync_status?: string | null;
  unmapped_statuses_count: number;
  last_sync_at?: string | null;
  sync_duration_seconds?: number | null;
}

export interface OrganicLeadTimelineItem {
  status: string;
  previous_status?: string | null;
  status_changed_at: string;
  status_changed_at_ist: string;
  source: string;
  history_confidence: string;
}

export interface OrganicLeadListItem {
  id: number;
  telecrm_lead_id: string;
  name: string;
  phone: string;
  email: string;
  assignee: string;
  assignee_name?: string | null;
  current_status: string;
  telecrm_current_status_raw?: string | null;
  created_on: string;
  created_on_ist: string;
  created_on_date: string;
  days_in_current_status: number;
  age_days: number;
  organic_lead: boolean;
  organic_lead_raw?: string | null;
  campaign_name?: string | null;
  data_origin: string;
}

export interface OrganicLeadDetail extends OrganicLeadListItem {
  current_status_changed_at?: string | null;
  current_status_changed_at_ist?: string | null;
  timeline: OrganicLeadTimelineItem[];
  raw_data?: Record<string, any> | null;
}

export interface PaginatedOrganicLeads {
  items: OrganicLeadListItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface OrganicSyncStatus {
  status: string;
  last_run_started_at?: string | null;
  last_successful_sync_at?: string | null;
  last_sync_duration_seconds?: number | null;
  next_scheduled_sync_at?: string | null;
  records_fetched: number;
  unique_records: number;
  records_inserted: number;
  records_updated: number;
  records_missing: number;
  duplicate_records: number;
  organic_detected?: number;
  organic_conflicts?: number;
  organic_inserted?: number;
  organic_updated?: number;
  organic_skipped?: number;
  organic_failed?: number;
  warning_details?: Array<{ lead_id?: string; type?: string; detail?: string }> | null;
  telecrm_total_count: number;
  sync_status_detail?: string | null;
  error_count: number;
  error_message?: string | null;
}


