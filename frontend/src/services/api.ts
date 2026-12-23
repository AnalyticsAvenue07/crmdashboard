import {
  Campaign,
  CampaignListResponse,
  DashboardSummary,
  StatusTrendResponse,
  StatusTransitionResponse,
  CohortAnalysisResponse,
  FunnelResponse,
  DataIntegrityResponse,
  SyncStatus,
  PaginatedLeads,
  LeadDetail,
  CurrentStatusDistribution,
  ReconciliationSummary,
  CreatedOnCohortMatrix,
  AssigneeListResponse,
  AssigneeDetailResponse,
  OrganicSummary,
  OrganicStatusDistribution,
  OrganicCohortMatrix,
  OrganicReconciliation,
  OrganicSyncStatus,
  PaginatedOrganicLeads,
  OrganicLeadDetail,
} from '../types/dashboard';

import {
  TemplatesResponse,
  SendEmailRequest,
  SendEmailResponse,
  SendWhatsAppRequest,
  SendWhatsAppResponse,
  CommunicationHistoryResponse,
} from '../types/communication';
const API_BASE = '/api';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`API Error ${res.status}: ${errText || res.statusText}`);
  }

  return res.json();
}

export const api = {
  getCampaigns: () => fetchJson<CampaignListResponse>('/campaigns'),

  getCampaign: (campaignId?: string) => {
    const url = campaignId ? `/campaigns/${encodeURIComponent(campaignId)}` : '/campaign';
    return fetchJson<Campaign>(url);
  },

  getSyncStatus: () => fetchJson<SyncStatus>('/sync/status'),

  triggerSync: (fullHistorical = false) =>
    fetchJson<{ status: string; message: string }>('/sync/run?full_historical=' + fullHistorical, {
      method: 'POST',
    }),

  seedDemo: () =>
    fetchJson<{ status: string; message: string }>('/sync/seed-demo', {
      method: 'POST',
    }),

  getSummary: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<DashboardSummary>(`/dashboard/summary?${params.toString()}`);
  },

  getCreatedOnCohorts: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<CreatedOnCohortMatrix>(`/dashboard/created-on-cohorts?${params.toString()}`);
  },

  getStatusTrends: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<StatusTrendResponse>(`/dashboard/status-trends?${params.toString()}`);
  },

  getStatusTransitions: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<StatusTransitionResponse>(`/dashboard/status-transitions?${params.toString()}`);
  },

  getCohorts: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<CohortAnalysisResponse>(`/dashboard/cohorts?${params.toString()}`);
  },

  getFunnel: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<FunnelResponse>(`/dashboard/funnel?${params.toString()}`);
  },

  getDataIntegrity: (campaignId?: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    return fetchJson<DataIntegrityResponse>(`/dashboard/integrity?${params.toString()}`);
  },

  getLeads: (params: {
    campaignId?: string;
    page?: number;
    pageSize?: number;
    search?: string;
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
    transitionFrom?: string;
    transitionTo?: string;
  }) => {
    const query = new URLSearchParams();
    if (params.campaignId) query.append('campaign_id', params.campaignId);
    if (params.page) query.append('page', params.page.toString());
    if (params.pageSize) query.append('page_size', params.pageSize.toString());
    if (params.search) query.append('search', params.search);
    if (params.cohortDate) query.append('cohort_date', params.cohortDate);
    if (params.currentStatus) query.append('current_status', params.currentStatus);
    if (params.assignee) query.append('assignee', params.assignee);
    if (params.transitionFrom) query.append('transition_from', params.transitionFrom);
    if (params.transitionTo) query.append('transition_to', params.transitionTo);

    return fetchJson<PaginatedLeads>(`/leads?${query.toString()}`);
  },

  getLeadDetail: (leadId: number) => fetchJson<LeadDetail>(`/leads/${leadId}`),

  getCurrentStatus: (campaignId?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    return fetchJson<CurrentStatusDistribution>(`/dashboard/current-status?${params.toString()}`);
  },

  getReconciliation: (campaignId?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    return fetchJson<ReconciliationSummary>(`/dashboard/reconciliation?${params.toString()}`);
  },

  getStatusLineage: (status?: string, campaignId?: string) => {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (campaignId) params.append('campaign_id', campaignId);
    return fetchJson<{ campaign: string; total_lineage_entries: number; lineage: any[] }>(`/debug/status-lineage?${params.toString()}`);
  },

  getHealth: () => fetchJson<{ status: string; environment?: string }>('/health'),

  getAssignees: (campaignId?: string, startDate?: string, endDate?: string, dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('from_date', startDate);
    if (endDate) params.append('to_date', endDate);
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<AssigneeListResponse>(`/dashboard/assignees?${params.toString()}`);
  },

  getAssigneeDetail: (assigneeId: string, campaignId?: string, startDate?: string, endDate?: string, dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (campaignId) params.append('campaign_id', campaignId);
    if (startDate) params.append('from_date', startDate);
    if (endDate) params.append('to_date', endDate);
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<AssigneeDetailResponse>(`/dashboard/assignees/${encodeURIComponent(assigneeId)}?${params.toString()}`);
  },


  // --------------------------------------------------
  // Organic Leads API Methods
  // --------------------------------------------------
  getOrganicSummary: (startDate?: string, endDate?: string, dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<OrganicSummary>(`/organic/summary?${params.toString()}`);
  },

  getOrganicStatusDistribution: (dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<OrganicStatusDistribution>(`/organic/status-distribution?${params.toString()}`);
  },

  getOrganicCohorts: (startDate?: string, endDate?: string, dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<OrganicCohortMatrix>(`/organic/cohorts?${params.toString()}`);
  },

  getOrganicReconciliation: (dataOrigin?: string) => {
    const params = new URLSearchParams();
    if (dataOrigin) params.append('data_origin', dataOrigin);
    return fetchJson<OrganicReconciliation>(`/organic/reconciliation?${params.toString()}`);
  },

  getOrganicLeads: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
    dataOrigin?: string;
  }) => {
    const query = new URLSearchParams();
    if (params.page) query.append('page', params.page.toString());
    if (params.pageSize) query.append('page_size', params.pageSize.toString());
    if (params.search) query.append('search', params.search);
    if (params.cohortDate) query.append('cohort_date', params.cohortDate);
    if (params.currentStatus) query.append('current_status', params.currentStatus);
    if (params.assignee) query.append('assignee', params.assignee);
    if (params.dataOrigin) query.append('data_origin', params.dataOrigin);
    return fetchJson<PaginatedOrganicLeads>(`/organic/leads?${query.toString()}`);
  },

  getOrganicLeadDetail: (leadId: number) =>
    fetchJson<OrganicLeadDetail>(`/organic/leads/${leadId}`),

  getOrganicSyncStatus: () =>
    fetchJson<OrganicSyncStatus>('/organic/sync/status'),

  triggerOrganicSync: (fullHistorical = false) =>
    fetchJson<{ status: string; message: string }>(`/organic/sync?full_historical=${fullHistorical}`, {
      method: 'POST',
    }),

  // --------------------------------------------------
  // Communication API Methods
  // --------------------------------------------------
  getCommunicationTemplates: () =>
    fetchJson<TemplatesResponse>('/leads/communicate/templates'),

  sendEmail: (leadId: number, req: SendEmailRequest) =>
    fetchJson<SendEmailResponse>(`/leads/${leadId}/communicate/email`, {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  sendWhatsApp: (leadId: number, req: SendWhatsAppRequest) =>
    fetchJson<SendWhatsAppResponse>(`/leads/${leadId}/communicate/whatsapp`, {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  retryWhatsApp: (leadId: number, logId: number) =>
    fetchJson<SendWhatsAppResponse>(`/leads/${leadId}/communicate/whatsapp/${logId}/retry`, {
      method: 'POST',
    }),

  getCommunicationHistory: (leadId: number, channel?: string, direction?: string, limit = 50) => {
    const params = new URLSearchParams();
    if (channel) params.append('channel', channel);
    if (direction) params.append('direction', direction);
    params.append('limit', limit.toString());
    return fetchJson<CommunicationHistoryResponse>(`/leads/${leadId}/communicate?${params.toString()}`);
  },
};


