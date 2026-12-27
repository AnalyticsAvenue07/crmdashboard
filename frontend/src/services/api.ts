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
import {
  AdminUserActionResponse,
  AdminUserSummary,
  ChangePasswordRequest,
  LoginRequest,
  LoginResponse,
  PaginatedAdminUsers,
  PaginatedAuditLogs,
  RegisterRequest,
  RegisterResponse,
  UserProfile,
} from '../types/auth';
import {
  LeadLifecycleTimelineResponse,
  LeadSummaryAssigneeResponse,
  LeadSummaryFiltersResponse,
  LeadSummaryQueryFilters,
  LeadSummaryStats,
  LifecycleSyncStatusResponse,
  OtherActivitiesResponse,
  PaginatedLeadSummary,
} from '../types/leadSummary';

const API_BASE = '/api';
const CSRF_COOKIE_NAME = 'telecrm_csrf';

let authExpiredHandler: (() => void) | null = null;

export function setAuthExpiredHandler(handler: (() => void) | null) {
  authExpiredHandler = handler;
}

function getCsrfTokenFromCookie(): string | null {
  try {
    const cookies = document.cookie ? document.cookie.split(';') : [];
    for (const part of cookies) {
      const [rawKey, ...rest] = part.trim().split('=');
      if (rawKey === CSRF_COOKIE_NAME) {
        return decodeURIComponent(rest.join('='));
      }
    }
  } catch {
    // Ignore cookie parse issues
  }
  return null;
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };

  if (isMutating) {
    const csrf = getCsrfTokenFromCookie();
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!res.ok) {
    let detail = res.statusText || `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body && typeof body.detail === 'string') {
        detail = body.detail;
      } else if (body && Array.isArray(body.detail) && body.detail[0]?.msg) {
        detail = body.detail.map((d: { msg: string }) => d.msg).join(' ');
      }
    } catch {
      try {
        const text = await res.text();
        if (text) detail = text;
      } catch {
        // ignore
      }
    }

    if (
      res.status === 401 &&
      !url.startsWith('/auth/login') &&
      !url.startsWith('/auth/register') &&
      !url.startsWith('/auth/me')
    ) {
      if (authExpiredHandler) authExpiredHandler();
    }

    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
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

  // --------------------------------------------------
  // Authentication & RBAC API Methods
  // --------------------------------------------------
  register: (req: RegisterRequest) =>
    fetchJson<RegisterResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  login: (req: LoginRequest) =>
    fetchJson<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  logout: () =>
    fetchJson<{ message: string }>('/auth/logout', {
      method: 'POST',
    }),

  getMe: () => fetchJson<UserProfile>('/auth/me'),

  changePassword: (req: ChangePasswordRequest) =>
    fetchJson<{ message: string; user: UserProfile }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  // --------------------------------------------------
  // Super Admin User Access Management API Methods
  // --------------------------------------------------
  getAdminUsersSummary: () => fetchJson<AdminUserSummary>('/admin/users/summary'),

  getAdminUsers: (params: { status?: string; search?: string; page?: number; pageSize?: number }) => {
    const query = new URLSearchParams();
    if (params.status) query.append('status', params.status);
    if (params.search) query.append('search', params.search);
    if (params.page) query.append('page', String(params.page));
    if (params.pageSize) query.append('page_size', String(params.pageSize));
    return fetchJson<PaginatedAdminUsers>(`/admin/users?${query.toString()}`);
  },

  approveUser: (userId: number, role: 'ADMIN' | 'ASSIGNEE') =>
    fetchJson<AdminUserActionResponse>(`/admin/users/${userId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  rejectUser: (userId: number, reason?: string) =>
    fetchJson<AdminUserActionResponse>(`/admin/users/${userId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || null }),
    }),

  changeUserRole: (userId: number, role: 'ADMIN' | 'ASSIGNEE') =>
    fetchJson<AdminUserActionResponse>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  suspendUser: (userId: number, reason?: string) =>
    fetchJson<AdminUserActionResponse>(`/admin/users/${userId}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || null }),
    }),

  restoreUser: (userId: number) =>
    fetchJson<AdminUserActionResponse>(`/admin/users/${userId}/restore`, {
      method: 'POST',
    }),

  getAdminAuditLogs: (params: { action?: string; targetUserId?: number; page?: number; pageSize?: number }) => {
    const query = new URLSearchParams();
    if (params.action) query.append('action', params.action);
    if (params.targetUserId) query.append('target_user_id', String(params.targetUserId));
    if (params.page) query.append('page', String(params.page));
    if (params.pageSize) query.append('page_size', String(params.pageSize));
    return fetchJson<PaginatedAuditLogs>(`/admin/audit-logs?${query.toString()}`);
  },

  // --------------------------------------------------
  // Lead Summary — All-Campaign Lifecycle Analytics
  // --------------------------------------------------
  getLeadSummaryStats: (filters: LeadSummaryQueryFilters) => {
    const q = new URLSearchParams();
    if (filters.campaignKey && filters.campaignKey !== 'all') q.append('campaign_key', filters.campaignKey);
    if (filters.assignee && filters.assignee !== 'all') q.append('assignee', filters.assignee);
    if (filters.currentStatus && filters.currentStatus !== 'all') q.append('current_status', filters.currentStatus);
    if (filters.completeness && filters.completeness !== 'all') q.append('completeness', filters.completeness);
    if (filters.startDate) q.append('start_date', filters.startDate);
    if (filters.endDate) q.append('end_date', filters.endDate);
    if (filters.search) q.append('search', filters.search);
    return fetchJson<LeadSummaryStats>(`/lead-summary/stats?${q.toString()}`);
  },

  getLeadSummaryLeads: (filters: LeadSummaryQueryFilters) => {
    const q = new URLSearchParams();
    if (filters.campaignKey && filters.campaignKey !== 'all') q.append('campaign_key', filters.campaignKey);
    if (filters.assignee && filters.assignee !== 'all') q.append('assignee', filters.assignee);
    if (filters.currentStatus && filters.currentStatus !== 'all') q.append('current_status', filters.currentStatus);
    if (filters.completeness && filters.completeness !== 'all') q.append('completeness', filters.completeness);
    if (filters.startDate) q.append('start_date', filters.startDate);
    if (filters.endDate) q.append('end_date', filters.endDate);
    if (filters.search) q.append('search', filters.search);
    q.append('page', String(filters.page || 1));
    q.append('page_size', String(filters.pageSize || 25));
    q.append('sort_by', filters.sortBy || 'original_created_at');
    q.append('sort_dir', filters.sortDir || 'desc');
    return fetchJson<PaginatedLeadSummary>(`/lead-summary/leads?${q.toString()}`);
  },

  getLeadSummaryTimeline: (lifecycleLeadId: number) =>
    fetchJson<LeadLifecycleTimelineResponse>(`/lead-summary/leads/${lifecycleLeadId}/timeline`),

  getLeadSummaryOtherActivities: (lifecycleLeadId: number, skip = 0, limit = 10) =>
    fetchJson<OtherActivitiesResponse>(`/lead-summary/leads/${lifecycleLeadId}/other-activities?skip=${skip}&limit=${limit}`),

  getLeadSummaryAssignees: (filters: LeadSummaryQueryFilters) => {
    const q = new URLSearchParams();
    if (filters.campaignKey && filters.campaignKey !== 'all') q.append('campaign_key', filters.campaignKey);
    if (filters.assignee && filters.assignee !== 'all') q.append('assignee', filters.assignee);
    if (filters.startDate) q.append('start_date', filters.startDate);
    if (filters.endDate) q.append('end_date', filters.endDate);
    return fetchJson<LeadSummaryAssigneeResponse>(`/lead-summary/assignees?${q.toString()}`);
  },

  getLeadSummaryFilters: () => fetchJson<LeadSummaryFiltersResponse>('/lead-summary/filters'),

  getLeadSummarySyncStatus: () => fetchJson<LifecycleSyncStatusResponse>('/lead-summary/sync/status'),

  triggerLeadSummarySync: (mode: 'INCREMENTAL' | 'FULL_BACKFILL' | 'RETRY_FAILED' = 'INCREMENTAL') =>
    fetchJson<{ status: string; message: string; mode: string }>(`/lead-summary/sync/run?mode=${mode}`, {
      method: 'POST',
    }),

  refreshLeadSummarySingleLead: (telecrmLeadId: string) =>
    fetchJson<LeadLifecycleTimelineResponse>(`/lead-summary/sync/lead/${encodeURIComponent(telecrmLeadId)}`, {
      method: 'POST',
    }),
};


