import { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './services/api';
import { Navbar } from './components/Navbar';
import { KpiCards } from './components/KpiCards';
import { CreatedOnCohortTable } from './components/CreatedOnCohortTable';
import { StatusTrendChart } from './components/StatusTrendChart';
import { StatusTransitionChart } from './components/StatusTransitionChart';
import { ExecutiveFunnel } from './components/ExecutiveFunnel';
import { CohortAnalysisTable } from './components/CohortAnalysisTable';
import { DataIntegrityPanel } from './components/DataIntegrityPanel';
import { LeadDrilldownModal } from './components/LeadDrilldownModal';
import { LeadDetailDrawer } from './components/LeadDetailDrawer';
import { CurrentStatusDonut } from './components/CurrentStatusDonut';
import { ReconciliationPanel } from './components/ReconciliationPanel';
import { AssigneePerformancePage } from './components/AssigneePerformancePage';
import { OrganicLeadsPage } from './components/OrganicLeadsPage';
import { LeadSummaryPage } from './components/LeadSummaryPage';
import { OrganicReconciliationPanel } from './components/OrganicReconciliationPanel';
import { ExportButton } from './components/ExportButton';
import { ToastContainer } from './components/Toast';
import { notifyToast } from './services/exportService';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { RegisterPage } from './components/auth/RegisterPage';
import { PendingApprovalPage } from './components/auth/PendingApprovalPage';
import { ForcePasswordChangePage } from './components/auth/ForcePasswordChangePage';
import { UserAccessManagementPage } from './components/admin/UserAccessManagementPage';
import { ShieldCheck, Sparkles, AlertTriangle, RefreshCw, Loader2, Activity, Server, CheckCircle2 } from 'lucide-react';
import { getPillStyle, PILL_BASE_CLASSES } from './tokens';




const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 60 * 1000,
    },
  },
});

function getTodayIST(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function DashboardContent() {
  const qc = useQueryClient();
  const { user, isSuperAdmin, canManageCrm, logout } = useAuth();
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  // Campaign selection state (persists in URL ?campaign=...)
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('campaign') || '';
  });

  // Date Range State: defaults to Sep 1, 2026 (campaign launch) through TODAY (Asia/Kolkata)
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState(getTodayIST());

  // Navigation & Deep Linking State (Section 8 & 49)
  const [activeNavTab, setActiveNavTab] = useState<string>(() => {
    const path = window.location.pathname;
    if (path.startsWith('/user-management')) return 'user-management';
    if (path.startsWith('/lead-summary')) return 'lead-summary';
    if (path.startsWith('/assignees')) return 'assignees';
    if (path.startsWith('/organic-leads')) return 'organic';
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') || 'overview';
  });

  // Guard privileged tabs client-side (backend remains authoritative)
  useEffect(() => {
    if (activeNavTab === 'user-management' && !isSuperAdmin) {
      setActiveNavTab('overview');
      window.history.replaceState(null, '', '/');
    }
    if ((activeNavTab === 'leads' || activeNavTab === 'lead-summary') && !canManageCrm) {
      setActiveNavTab('overview');
      window.history.replaceState(null, '', '/');
    }
  }, [activeNavTab, isSuperAdmin, canManageCrm]);

  const { data: adminUsersSummary } = useQuery({
    queryKey: ['adminUsersSummary'],
    queryFn: api.getAdminUsersSummary,
    enabled: isSuperAdmin,
    refetchInterval: 30000,
  });

  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string | null>(() => {
    const path = window.location.pathname;
    if (path.startsWith('/assignees/')) {
      const seg = path.replace('/assignees/', '').trim();
      return seg ? decodeURIComponent(seg) : null;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get('assignee_id') || params.get('assignee') || null;
  });

  // Fetch dynamic list of Facebook campaigns from backend
  const {
    data: campaignsData,
    isLoading: isCampaignsLoading,
    isError: isCampaignsError,
    error: campaignsError,
    refetch: refetchCampaigns,
  } = useQuery({
    queryKey: ['campaigns'],
    queryFn: api.getCampaigns,
  });

  const selectedCampaign = campaignsData?.campaigns.find(
    (c) => c.telecrm_campaign_id === selectedCampaignId || String(c.id) === selectedCampaignId
  );
  const currentCampaignName = selectedCampaign?.name || campaignsData?.campaigns?.[0]?.name || 'AA | Lead | TN | GenAI + Data Analytics | Sep 01';

  // Helper to synchronize URL query params and paths
  const updateUrl = (newCampaignId?: string, newTab?: string, newAssigneeId?: string | null) => {
    const cId = newCampaignId !== undefined ? newCampaignId : selectedCampaignId;
    const tab = newTab !== undefined ? newTab : activeNavTab;
    const aId = newAssigneeId !== undefined ? newAssigneeId : selectedAssigneeId;

    let path = '/';
    const params = new URLSearchParams();

    if (tab === 'assignees') {
      path = aId ? `/assignees/${encodeURIComponent(aId)}` : '/assignees';
    } else if (tab === 'organic') {
      path = '/organic-leads';
    } else if (tab === 'lead-summary') {
      path = '/lead-summary';
    } else if (tab === 'user-management') {
      path = '/user-management';
    } else {
      if (tab !== 'overview') {
        params.set('tab', tab);
      }
    }

    if (cId) {
      params.set('campaign', cId);
    }

    const qs = params.toString();
    const targetUrl = qs ? `${path}?${qs}` : path;
    window.history.pushState(null, '', targetUrl);
  };

  // Sync selectedCampaignId when campaignsData arrives if empty or not found
  useEffect(() => {
    if (campaignsData?.campaigns && campaignsData.campaigns.length > 0) {
      if (!selectedCampaignId) {
        const defaultCampId = campaignsData.selected_campaign_id || campaignsData.campaigns[0].telecrm_campaign_id;
        setSelectedCampaignId(defaultCampId);
        const defaultCamp = campaignsData.campaigns.find(c => c.telecrm_campaign_id === defaultCampId);
        if (defaultCamp?.earliest_lead_date) {
          setStartDate(defaultCamp.earliest_lead_date);
        }
        updateUrl(defaultCampId, activeNavTab, selectedAssigneeId);
      } else {
        const match = campaignsData.campaigns.find(
          c => c.telecrm_campaign_id === selectedCampaignId || String(c.id) === selectedCampaignId
        );
        if (match?.earliest_lead_date && startDate === '2026-09-01' && match.telecrm_campaign_id !== 'camp_fb_sep01') {
          setStartDate(match.earliest_lead_date);
        }
      }
    }
  }, [campaignsData]);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      const urlCamp = params.get('campaign');
      if (urlCamp) {
        setSelectedCampaignId(urlCamp);
      }

      if (path.startsWith('/user-management')) {
        setActiveNavTab(isSuperAdmin ? 'user-management' : 'overview');
        setSelectedAssigneeId(null);
      } else if (path.startsWith('/assignees/')) {
        const seg = path.replace('/assignees/', '').trim();
        setActiveNavTab('assignees');
        setSelectedAssigneeId(seg ? decodeURIComponent(seg) : null);
      } else if (path.startsWith('/assignees')) {
        setActiveNavTab('assignees');
        setSelectedAssigneeId(null);
      } else if (path.startsWith('/organic-leads')) {
        setActiveNavTab('organic');
        setSelectedAssigneeId(null);
      } else if (path.startsWith('/lead-summary')) {
        setActiveNavTab(canManageCrm ? 'lead-summary' : 'overview');
        setSelectedAssigneeId(null);
      } else {
        const tab = params.get('tab') || 'overview';
        setActiveNavTab(tab);
        setSelectedAssigneeId(params.get('assignee_id') || null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectCampaign = (newCampId: string) => {
    setSelectedCampaignId(newCampId);
    const selectedCamp = campaignsData?.campaigns.find(
      c => c.telecrm_campaign_id === newCampId || String(c.id) === newCampId
    );
    if (selectedCamp?.earliest_lead_date) {
      setStartDate(selectedCamp.earliest_lead_date);
    }
    updateUrl(newCampId, activeNavTab, selectedAssigneeId);
  };

  const handleNavigateTab = (tab: string, assigneeId?: string | null) => {
    if (tab === 'user-management' && !isSuperAdmin) return;
    if ((tab === 'leads' || tab === 'lead-summary') && !canManageCrm) return;
    setActiveNavTab(tab);
    if (tab === 'assignees') {
      setSelectedAssigneeId(assigneeId || null);
      updateUrl(selectedCampaignId, 'assignees', assigneeId || null);
    } else if (tab === 'organic') {
      setSelectedAssigneeId(null);
      updateUrl(selectedCampaignId, 'organic', null);
    } else if (tab === 'lead-summary') {
      setSelectedAssigneeId(null);
      updateUrl(selectedCampaignId, 'lead-summary', null);
    } else if (tab === 'user-management') {
      setSelectedAssigneeId(null);
      updateUrl(selectedCampaignId, 'user-management', null);
    } else if (tab === 'leads') {
      setSelectedAssigneeId(null);
      updateUrl(selectedCampaignId, tab, null);
      setDrilldownTitle('All Campaign Leads');
      setDrilldownSubtitle('Live campaign leads drilldown');
      setDrilldownParams({});
      setDrilldownSearch('');
      setDrilldownPage(1);
      setIsDrilldownOpen(true);
    } else {
      setSelectedAssigneeId(null);
      updateUrl(selectedCampaignId, tab, null);
    }
  };


  const handleAssigneeDrilldown = (params: {
    assignee: string;
    currentStatus?: string;
    cohortDate?: string;
    transitionFrom?: string;
    transitionTo?: string;
    title?: string;
  }) => {
    if (!canManageCrm) return;
    const subtitle = [
      params.assignee ? `Assignee: ${params.assignee}` : null,
      params.currentStatus ? `Status: ${params.currentStatus}` : null,
      params.cohortDate ? `Created: ${params.cohortDate}` : null,
      params.transitionFrom && params.transitionTo ? `Transition: ${params.transitionFrom} → ${params.transitionTo}` : null,
    ].filter(Boolean).join(' · ');

    setDrilldownTitle(params.title || `${params.assignee} Leads`);
    setDrilldownSubtitle(subtitle || 'Filtered Campaign Leads');
    setDrilldownParams({
      assignee: params.assignee,
      currentStatus: params.currentStatus,
      cohortDate: params.cohortDate,
      transitionFrom: params.transitionFrom,
      transitionTo: params.transitionTo,
    });
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  // Drill-down State
  const [isDrilldownOpen, setIsDrilldownOpen] = useState(false);
  const [drilldownTitle, setDrilldownTitle] = useState('');
  const [drilldownSubtitle, setDrilldownSubtitle] = useState('');
  const [drilldownParams, setDrilldownParams] = useState<{
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
    transitionFrom?: string;
    transitionTo?: string;
  }>({});
  const [drilldownSearch, setDrilldownSearch] = useState('');
  const [drilldownPage, setDrilldownPage] = useState(1);

  // Lead Detail State
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);


  // Queries
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
  });
  const isProduction = health?.environment?.toLowerCase() === 'production';

  const { data: syncStatus, refetch: refetchSync } = useQuery({
    queryKey: ['syncStatus'],
    queryFn: api.getSyncStatus,
    refetchInterval: 15000,
  });

  const { data: organicSyncStatus, refetch: refetchOrganicSync } = useQuery({
    queryKey: ['organicSyncStatus'],
    queryFn: api.getOrganicSyncStatus,
    refetchInterval: 15000,
  });

  const {
    data: currentStatus,
    isLoading: isCurrentStatusLoading,
    isError: isCurrentStatusError,
    error: currentStatusError,
    refetch: refetchCurrentStatus,
  } = useQuery({
    queryKey: ['currentStatus', selectedCampaignId],
    queryFn: () => api.getCurrentStatus(selectedCampaignId),
    refetchInterval: 30000,
  });

  const { data: reconciliation, refetch: refetchRecon, isLoading: isReconLoading } = useQuery({
    queryKey: ['reconciliation', selectedCampaignId],
    queryFn: () => api.getReconciliation(selectedCampaignId),
  });

  const { data: organicReconciliation, refetch: refetchOrganicRecon, isLoading: isOrganicReconLoading } = useQuery({
    queryKey: ['organicReconciliationSync'],
    queryFn: () => api.getOrganicReconciliation(),
    enabled: activeNavTab === 'sync',
  });

  const {
    data: summary,
    isFetching: isSummaryFetching,
    isError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['summary', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getSummary(selectedCampaignId, startDate, endDate),
  });

  const isApiUnavailable = isCampaignsError || isSummaryError || isCurrentStatusError;
  const apiErrorMessage =
    (campaignsError as Error | null)?.message ||
    (summaryError as Error | null)?.message ||
    (currentStatusError as Error | null)?.message ||
    'Unable to reach the backend API. Please verify the backend service is running.';

  const { data: createdOnCohorts } = useQuery({
    queryKey: ['createdOnCohorts', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getCreatedOnCohorts(selectedCampaignId, startDate, endDate),
  });

  const { data: trends } = useQuery({
    queryKey: ['trends', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getStatusTrends(selectedCampaignId, startDate, endDate),
  });

  const { data: transitions } = useQuery({
    queryKey: ['transitions', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getStatusTransitions(selectedCampaignId, startDate, endDate),
  });

  const { data: cohorts } = useQuery({
    queryKey: ['cohorts', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getCohorts(selectedCampaignId, startDate, endDate),
  });

  const { data: funnel } = useQuery({
    queryKey: ['funnel', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getFunnel(selectedCampaignId, startDate, endDate),
  });

  const { data: integrity } = useQuery({
    queryKey: ['integrity', selectedCampaignId, startDate, endDate],
    queryFn: () => api.getDataIntegrity(selectedCampaignId, startDate, endDate),
  });

  // Drilldown Leads Query (Admin & Super Admin only)
  const { data: drilldownLeads, isLoading: isDrilldownLoading } = useQuery({
    queryKey: ['drilldownLeads', selectedCampaignId, drilldownParams, drilldownSearch, drilldownPage],
    queryFn: () =>
      api.getLeads({
        campaignId: selectedCampaignId,
        ...drilldownParams,
        search: drilldownSearch || undefined,
        page: drilldownPage,
        pageSize: 25,
      }),
    enabled: isDrilldownOpen && canManageCrm,
  });

  // Single Lead Detail Query (Admin & Super Admin only)
  const { data: leadDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: ['leadDetail', selectedLeadId],
    queryFn: () => (selectedLeadId ? api.getLeadDetail(selectedLeadId) : Promise.reject('No ID')),
    enabled: isDetailOpen && canManageCrm && selectedLeadId !== null,
  });

  // Mutations
  const syncMutation = useMutation({
    mutationFn: () => api.triggerSync(false),
    onSuccess: (res) => {
      if (res.status === 'BUSY') {
        notifyToast('info', 'Sync Already Running', res.message);
      } else {
        notifyToast('success', 'TeleCRM Sync Started', res.message || 'Synchronization initiated.');
      }
      setTimeout(() => {
        refetchSync();
        qc.invalidateQueries();
      }, 1200);
    },
    onError: (err: Error) => {
      notifyToast('error', 'TeleCRM Sync Failed', err.message || 'Unable to trigger synchronization.');
    },
  });

  const organicSyncMutation = useMutation({
    mutationFn: () => api.triggerOrganicSync(false),
    onSuccess: (res) => {
      notifyToast('success', 'Organic Sync Started', res.message || 'Organic synchronization initiated.');
      setTimeout(() => {
        refetchOrganicSync();
        qc.invalidateQueries({ queryKey: ['organic-summary'] });
        qc.invalidateQueries({ queryKey: ['organic-cohorts'] });
        qc.invalidateQueries({ queryKey: ['organic-status-distribution'] });
        qc.invalidateQueries({ queryKey: ['organic-reconciliation'] });
      }, 1200);
    },
    onError: (err: Error) => {
      notifyToast('error', 'Organic Sync Failed', err.message || 'Unable to trigger organic synchronization.');
    },
  });


  const seedMutation = useMutation({
    mutationFn: api.seedDemo,
    onSuccess: () => {
      setStartDate('2026-09-02');
      setEndDate(getTodayIST());
      qc.invalidateQueries();
    },
  });

  // Handlers
  const handleDatePreset = (preset: 'acceptance' | '7d' | '14d' | '30d' | 'all') => {
    const today = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    if (preset === 'acceptance') {
      setStartDate('2026-09-02');
      setEndDate('2026-09-06');
    } else if (preset === '7d') {
      const d = new Date();
      d.setDate(today.getDate() - 7);
      setStartDate(fmt(d));
      setEndDate(getTodayIST());
    } else if (preset === '14d') {
      const d = new Date();
      d.setDate(today.getDate() - 14);
      setStartDate(fmt(d));
      setEndDate(getTodayIST());
    } else if (preset === 'all') {
      setStartDate('2026-09-01');
      setEndDate(getTodayIST());
    }
  };

  const handleCohortCellClick = (params: { cohortDate?: string; currentStatus?: string }) => {
    if (!canManageCrm) return;
    const { cohortDate, currentStatus: status } = params;
    if (cohortDate && status) {
      setDrilldownTitle(`${status} (Created ${cohortDate})`);
      setDrilldownSubtitle(`Leads created on ${cohortDate} currently in status '${status}'`);
      setDrilldownParams({ cohortDate, currentStatus: status });
    } else if (cohortDate) {
      setDrilldownTitle(`Created on ${cohortDate}`);
      setDrilldownSubtitle(`All leads created on ${cohortDate}`);
      setDrilldownParams({ cohortDate });
    } else if (status) {
      setDrilldownTitle(`${status} Leads`);
      setDrilldownSubtitle(`All campaign leads currently in status '${status}'`);
      setDrilldownParams({ currentStatus: status });
    } else {
      setDrilldownTitle('All Campaign Leads');
      setDrilldownSubtitle('All distinct leads belonging to this campaign');
      setDrilldownParams({});
    }
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleCohortClick = (cohortDate: string) => {
    if (!canManageCrm) return;
    setDrilldownTitle(`Created Cohort: ${cohortDate}`);
    setDrilldownSubtitle(`Leads that originated on ${cohortDate}`);
    setDrilldownParams({ cohortDate });
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleTransitionClick = (fromStatus: string, toStatus: string) => {
    if (!canManageCrm) return;
    setDrilldownTitle(`${fromStatus} → ${toStatus}`);
    setDrilldownSubtitle(`Status change transition activity`);
    setDrilldownParams({ transitionFrom: fromStatus, transitionTo: toStatus });
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleStatusCardClick = (status: string) => {
    if (!canManageCrm) return;
    setDrilldownTitle(`${status} Leads`);
    setDrilldownSubtitle(`Current Campaign Leads in status ${status}`);
    setDrilldownParams({ currentStatus: status });
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleLeadClick = (leadId: number) => {
    if (!canManageCrm) return;
    setSelectedLeadId(leadId);
    setIsDetailOpen(true);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col font-sans antialiased">
      {/* Top Navbar */}
      <Navbar
        campaignName={currentCampaignName}
        campaigns={campaignsData?.campaigns}
        selectedCampaignId={selectedCampaignId}
        onSelectCampaign={handleSelectCampaign}
        isCampaignsLoading={isCampaignsLoading}
        syncStatus={syncStatus}
        organicSyncStatus={organicSyncStatus}
        isSyncing={syncMutation.isPending || syncStatus?.status === 'SYNCING'}
        isOrganicSyncing={organicSyncMutation.isPending || organicSyncStatus?.status === 'SYNCING'}
        onRefresh={() => qc.invalidateQueries()}
        onSyncNow={() => syncMutation.mutate()}
        onOrganicSyncNow={() => organicSyncMutation.mutate()}
        onSeedDemo={() => seedMutation.mutate()}
        startDate={startDate}
        endDate={endDate}
        onDatePreset={handleDatePreset}
        isProduction={isProduction}
        isDemoMode={Boolean(summary?.data_origin_breakdown?.['DEMO'])}
        activeTab={activeNavTab}
        onTabChange={handleNavigateTab}
        user={user}
        isSuperAdmin={isSuperAdmin}
        canManageCrm={canManageCrm}
        pendingUsersCount={adminUsersSummary?.pending_count ?? 0}
        onLogout={logout}
        onChangePassword={() => setIsChangePasswordOpen(true)}
      />

      {/* Ambient hero container (Only for Campaign views) */}
      {activeNavTab !== 'assignees' && activeNavTab !== 'organic' && activeNavTab !== 'lead-summary' && activeNavTab !== 'user-management' && (
        <div className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-page)] tc-ambient-hero">
          <div className="absolute inset-0 tc-grid-bg opacity-30 pointer-events-none" aria-hidden="true" />
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5 pb-6 relative z-10 space-y-4">
            {/* Compact Status Context Strip */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-2.5 rounded-[10px] bg-[var(--bg-card)]/90 border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-6 w-6 rounded-[6px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                </div>
                <span className="leading-snug">
                  <strong className="text-[var(--text-primary)] font-medium">Campaign Active:</strong>{' '}
                  Dynamic date matrix tracking{' '}
                  <span className="text-[var(--text-primary)] font-medium font-mono tabular-nums">{startDate}</span>
                  {' '}to{' '}
                  <span className="text-[var(--text-primary)] font-medium font-mono tabular-nums">{endDate}</span>.{' '}
                  <span className="text-[var(--text-muted)]">New dates generate automatically at midnight IST.</span>
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`${PILL_BASE_CLASSES} font-mono`}
                  style={getPillStyle('positive')}
                >
                  <ShieldCheck className="h-3 w-3" />
                  Idempotent Sync Engine
                </span>
                <ExportButton
                  reportType="overview"
                  campaignId={selectedCampaignId}
                  startDate={startDate}
                  endDate={endDate}
                  label="Download Report"
                  buttonSize="sm"
                />
              </div>
            </div>

            {/* Section 1: KPI Cards */}
            <KpiCards summary={summary} onStatusClick={handleStatusCardClick} />
          </div>
        </div>
      )}

      {/* Main Dashboard Body */}
      {activeNavTab === 'user-management' && isSuperAdmin ? (
        <main className="flex-1 px-4 sm:px-6 py-6 space-y-6 max-w-[1440px] mx-auto w-full tc-fade-in">
          <UserAccessManagementPage />
        </main>
      ) : activeNavTab === 'lead-summary' && canManageCrm ? (
        <main className="flex-1 px-4 sm:px-6 py-6 space-y-6 max-w-[1440px] mx-auto w-full tc-fade-in">
          <LeadSummaryPage />
        </main>
      ) : activeNavTab === 'organic' ? (
        <main className="flex-1 px-4 sm:px-6 py-6 space-y-6 max-w-[1440px] mx-auto w-full tc-fade-in">
          <OrganicLeadsPage readOnly={!canManageCrm} />
        </main>
      ) : activeNavTab === 'assignees' ? (
        <main className="flex-1 px-4 sm:px-6 py-6 space-y-6 max-w-[1440px] mx-auto w-full tc-fade-in">
          <AssigneePerformancePage
            campaignId={selectedCampaignId}
            startDate={startDate}
            endDate={endDate}
            selectedAssigneeId={selectedAssigneeId}
            onSelectAssignee={(id) => {
              setSelectedAssigneeId(id);
              updateUrl(selectedCampaignId, 'assignees', id);
            }}
            onDrilldown={handleAssigneeDrilldown}
          />
        </main>
      ) : (

        <main className="flex-1 px-4 sm:px-6 py-6 space-y-6 max-w-[1440px] mx-auto w-full tc-fade-in">
          {/* Loading indicator when switching campaigns */}
          {isSummaryFetching && (
            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-[var(--accent-subtle)] border border-[var(--accent-border)] rounded-[10px] text-[12px] text-[#8BB3FA]">
              <div className="h-3.5 w-3.5 rounded-full border-2 border-[var(--accent-primary)] border-t-transparent animate-spin shrink-0" />
              <span>
                Updating analytics for <strong className="text-[var(--text-primary)]">{currentCampaignName}</strong>…
              </span>
            </div>
          )}

          {/* Backend API Unavailable banner */}
          {isApiUnavailable && !isSummaryFetching && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[12px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[12.5px]"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-[var(--danger)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--text-primary)]">Backend API Unavailable</p>
                  <p className="text-[var(--text-secondary)] font-mono text-[11.5px]">{apiErrorMessage}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  refetchCampaigns();
                  refetchSummary();
                  refetchCurrentStatus();
                  refetchRecon();
                  refetchSync();
                }}
                className="tc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry API
              </button>
            </div>
          )}

          {/* Empty state when campaign has 0 leads */}
          {!isApiUnavailable && selectedCampaign && selectedCampaign.lead_count === 0 && !isSummaryFetching && (
            <div className="tc-card p-10 text-center text-[var(--text-muted)] text-[12.5px] space-y-2">
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                No synchronized leads found for this campaign.
              </p>
              <p>Click &ldquo;Sync TeleCRM&rdquo; in the top bar to synchronize leads from TeleCRM for this campaign.</p>
            </div>
          )}

          {/* Section 1.5: TeleCRM Reconciliation Audit */}
          {(activeNavTab === 'overview' || activeNavTab === 'reconciliation' || activeNavTab === 'sync') && (
            <ReconciliationPanel
              reconciliation={reconciliation}
              onRefresh={refetchRecon}
              isLoading={isReconLoading}
              campaignId={selectedCampaignId}
            />
          )}

          {/* Sync Monitor: Operational Health & Diagnostic Telemetry */}
          {activeNavTab === 'sync' && (
            <div className="space-y-5">
              <div className="tc-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-10 w-10 rounded-[10px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
                    <Activity className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                      Synchronization Runs &amp; Diagnostic Telemetry
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                      Live TeleCRM sync execution history, record counts, execution latency, and error logs.
                    </p>
                  </div>
                </div>
                {canManageCrm && (
                  <ExportButton
                    reportType="sync-monitor"
                    label="Export Sync Audit"
                    buttonSize="sm"
                  />
                )}
              </div>

              <OrganicReconciliationPanel
                reconciliation={organicReconciliation}
                onRefresh={refetchOrganicRecon}
                isLoading={isOrganicReconLoading}
              />

              {syncStatus && (
                <div className="tc-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="h-8 w-8 rounded-[8px] border flex items-center justify-center shrink-0"
                        style={getPillStyle(
                          syncStatus.status === 'FAILED'
                            ? 'negative'
                            : syncStatus.status === 'SYNCING'
                            ? 'neutral'
                            : syncStatus.status === 'PARTIAL SYNC' || syncStatus.status === 'PARTIAL'
                            ? 'warning'
                            : 'positive',
                        )}
                      >
                        {syncStatus.status === 'SYNCING' ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : syncStatus.status === 'FAILED' ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <Server className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                            Campaign Sync Telemetry
                          </h4>
                          <span className={PILL_BASE_CLASSES} style={getPillStyle(syncStatus.status)}>
                            {syncStatus.status}
                          </span>
                        </div>
                        <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                          {syncStatus.sync_status_detail || 'No sync run recorded yet.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-[11.5px] font-mono text-[var(--text-muted)] shrink-0">
                      <span>
                        Trigger:{' '}
                        <strong className="text-[var(--text-primary)]">
                          {syncStatus.trigger_source || 'MANUAL'}
                        </strong>
                      </span>
                      {syncStatus.last_sync_duration_seconds !== undefined &&
                        syncStatus.last_sync_duration_seconds !== null && (
                          <span>
                            Duration:{' '}
                            <strong className="text-[var(--text-primary)]">
                              {syncStatus.last_sync_duration_seconds}s
                            </strong>
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[
                      {
                        label: 'Workspace Fetched',
                        value: syncStatus.workspace_fetched ?? syncStatus.leads_fetched,
                        color: 'var(--text-primary)',
                      },
                      {
                        label: 'Campaign Matched',
                        value: syncStatus.campaign_matched ?? 0,
                        color: 'var(--accent-primary)',
                      },
                      {
                        label: 'Campaign Ins / Upd',
                        value: `${syncStatus.leads_inserted} / ${syncStatus.leads_updated}`,
                        color: 'var(--success)',
                      },
                      {
                        label: 'Organic Detected',
                        value: syncStatus.organic_detected ?? 0,
                        color: 'var(--accent-primary)',
                      },
                      {
                        label: 'Organic Persisted',
                        value: (syncStatus.organic_inserted ?? 0) + (syncStatus.organic_updated ?? 0),
                        color: 'var(--success)',
                      },
                      {
                        label: 'Quarantined Conflicts',
                        value: syncStatus.organic_conflicts ?? 0,
                        color: (syncStatus.organic_conflicts ?? 0) > 0 ? 'var(--warning)' : 'var(--success)',
                      },
                      {
                        label: 'Organic Skipped',
                        value: syncStatus.organic_skipped ?? 0,
                        color: 'var(--text-secondary)',
                      },
                      {
                        label: 'Failed (Camp / Org)',
                        value: `${syncStatus.records_failed ?? 0} / ${syncStatus.organic_failed ?? 0}`,
                        color:
                          (syncStatus.records_failed ?? 0) + (syncStatus.organic_failed ?? 0) > 0
                            ? 'var(--danger)'
                            : 'var(--text-primary)',
                      },
                      {
                        label: 'Missing Leads',
                        value: syncStatus.missing_leads,
                        color: syncStatus.missing_leads > 0 ? 'var(--danger)' : 'var(--text-primary)',
                      },
                      {
                        label: 'Duplicate Leads',
                        value: syncStatus.duplicate_leads,
                        color: 'var(--text-primary)',
                      },
                    ].map((tile) => (
                      <div
                        key={tile.label}
                        className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]"
                      >
                        <span className="text-[11px] font-medium text-[var(--text-muted)] block">
                          {tile.label}
                        </span>
                        <span
                          className="text-[20px] font-semibold font-mono tabular-nums mt-1.5 block leading-none"
                          style={{ color: tile.color }}
                        >
                          {tile.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  {syncStatus.error_message && (
                    <div className="mx-5 mb-5 p-3.5 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[12px] text-[var(--danger)] font-mono flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span className="break-words">{syncStatus.error_message}</span>
                    </div>
                  )}

                  {syncStatus.warning_details && syncStatus.warning_details.length > 0 && (
                    <div className="mx-5 mb-5 p-3.5 rounded-[8px] bg-[var(--warning-bg)] border border-[var(--warning-border)] text-[11.5px] space-y-1.5">
                      <p className="font-semibold text-[var(--warning)] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Sync Warnings ({syncStatus.warning_details.length})
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                        {syncStatus.warning_details.map((w, i) => (
                          <div key={i} className="flex gap-2">
                            {w.lead_id && <span className="text-[var(--warning)] shrink-0">{w.lead_id}</span>}
                            <span className="break-words">{w.detail || w.type}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!syncStatus.error_message && (!syncStatus.warning_details || syncStatus.warning_details.length === 0) && (
                    <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                      <span>No active sync errors or warnings reported.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}


          {/* Section 1.8: Live Current Status Distribution Donut */}
          {(activeNavTab === 'overview') && (
            <CurrentStatusDonut
              data={currentStatus}
              onStatusClick={handleStatusCardClick}
              isLoading={isCurrentStatusLoading}
              isError={isCurrentStatusError}
              error={currentStatusError as Error | null}
              isSyncing={syncMutation.isPending || syncStatus?.status === 'SYNCING'}
              syncFailed={syncStatus?.status === 'FAILED'}
              syncErrorMessage={syncStatus?.error_message}
              onRetry={() => {
                refetchCurrentStatus();
                refetchSummary();
                refetchCampaigns();
              }}
              campaignId={selectedCampaignId}
            />
          )}

          {/* Section 2: Created-On Cohorts Primary Matrix */}
          {(activeNavTab === 'overview' || activeNavTab === 'cohorts') && (
            <div className="space-y-3">
              <CreatedOnCohortTable
                matrix={createdOnCohorts}
                onCellClick={handleCohortCellClick}
                campaignId={selectedCampaignId}
                startDate={startDate}
                endDate={endDate}
              />
            </div>
          )}

          {/* Section 3: Stacked Trends Chart */}
          {(activeNavTab === 'overview' || activeNavTab === 'cohorts') && (
            <StatusTrendChart trends={trends} />
          )}

          {/* Section 4 & 5: Funnel & Status Transition Activity */}
          {(activeNavTab === 'overview' || activeNavTab === 'transitions') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ExecutiveFunnel funnel={funnel} onStageClick={handleStatusCardClick} />
              <StatusTransitionChart
                transitions={transitions}
                onTransitionClick={handleTransitionClick}
                campaignId={selectedCampaignId}
                startDate={startDate}
                endDate={endDate}
              />
            </div>
          )}

          {/* Section 6: Created-On Cohort Analysis */}
          {(activeNavTab === 'overview' || activeNavTab === 'cohorts') && (
            <CohortAnalysisTable
              cohorts={cohorts}
              onCohortClick={handleCohortClick}
              campaignId={selectedCampaignId}
              startDate={startDate}
              endDate={endDate}
            />
          )}

          {/* Section 7: Data Integrity & Math Verification */}
          {(activeNavTab === 'overview' || activeNavTab === 'reconciliation') && (
            <DataIntegrityPanel integrity={integrity} />
          )}
        </main>
      )}

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-nav)]/70 px-6 py-4 text-center text-[11.5px] text-[var(--text-muted)]">
        TeleCRM Dynamic Campaign Intelligence · Target Isolation:{' '}
        <span className="text-[var(--text-secondary)] font-mono font-medium">
          {currentCampaignName}
        </span>{' '}
        · Timezone: Asia/Kolkata (IST)
      </footer>

      {/* Drill-down Leads Modal */}
      <LeadDrilldownModal
        isOpen={isDrilldownOpen && canManageCrm}
        title={drilldownTitle}
        subtitle={drilldownSubtitle}
        leads={drilldownLeads}
        isLoading={isDrilldownLoading}
        page={drilldownPage}
        onPageChange={setDrilldownPage}
        search={drilldownSearch}
        onSearchChange={setDrilldownSearch}
        campaignId={selectedCampaignId}
        drilldownParams={drilldownParams}
        onLeadClick={handleLeadClick}
        onAssigneeClick={(assigneeId) => {
          setIsDrilldownOpen(false);
          handleNavigateTab('assignees', assigneeId);
        }}
        onClose={() => setIsDrilldownOpen(false)}
      />

      {/* Single Lead Detail Drawer */}
      <LeadDetailDrawer
        isOpen={isDetailOpen && canManageCrm}
        lead={leadDetail}
        isLoading={isDetailLoading}
        canCommunicate={canManageCrm}
        onAssigneeClick={(assigneeId) => {
          setIsDetailOpen(false);
          handleNavigateTab('assignees', assigneeId);
        }}
        onClose={() => setIsDetailOpen(false)}
      />

      {/* Voluntary Change Password Modal */}
      {isChangePasswordOpen && (
        <ForcePasswordChangePage
          isModal
          onClose={() => setIsChangePasswordOpen(false)}
          onSuccess={() => {
            setIsChangePasswordOpen(false);
            notifyToast('success', 'Password Updated', 'Your password has been changed successfully.');
          }}
        />
      )}
    </div>
  );
}

function AuthGate() {
  const { user, isLoading, isPending } = useAuth();
  const [authView, setAuthView] = useState<'login' | 'register'>(() =>
    window.location.pathname.startsWith('/register') ? 'register' : 'login',
  );

  useEffect(() => {
    const onPop = () => {
      setAuthView(window.location.pathname.startsWith('/register') ? 'register' : 'login');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Redirect away from /login or /register once authenticated and active
  useEffect(() => {
    if (user && user.account_status === 'ACTIVE' && !user.must_change_password) {
      if (window.location.pathname === '/login' || window.location.pathname === '/register') {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [user]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-secondary)] flex flex-col items-center justify-center gap-3 tc-ambient-hero">
        <Loader2 className="h-6 w-6 text-[var(--accent-primary)] animate-spin" />
        <p className="text-[12px] font-mono">Verifying session…</p>
      </div>
    );
  }

  if (!user) {
    return authView === 'register' ? (
      <RegisterPage
        onSwitchToLogin={() => {
          setAuthView('login');
          window.history.pushState(null, '', '/login');
        }}
      />
    ) : (
      <LoginPage
        onSwitchToRegister={() => {
          setAuthView('register');
          window.history.pushState(null, '', '/register');
        }}
      />
    );
  }

  if (isPending) {
    return <PendingApprovalPage />;
  }

  if (user.must_change_password) {
    return <ForcePasswordChangePage />;
  }

  return <DashboardContent />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
      <ToastContainer />
    </QueryClientProvider>
  );
}
