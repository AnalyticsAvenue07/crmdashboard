import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GitBranch,
  RefreshCw,
  Download,
  ChevronDown,
  ShieldCheck,
  Table2,
  Users,
  Activity,
  Zap,
  RotateCw,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../services/api';
import { notifyToast } from '../services/exportService';
import { LeadSummaryQueryFilters } from '../types/leadSummary';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ErrorState } from './ui/Primitives';
import { LeadSummaryKpiCards } from './lead-summary/LeadSummaryKpiCards';
import { LeadSummaryFilters } from './lead-summary/LeadSummaryFilters';
import { LeadSummaryTable } from './lead-summary/LeadSummaryTable';
import { LeadSummaryAssigneePanel } from './lead-summary/LeadSummaryAssigneePanel';
import { LeadSummarySyncCoveragePanel } from './lead-summary/LeadSummarySyncCoveragePanel';

const DEFAULT_FILTERS: LeadSummaryQueryFilters = {
  campaignKey: 'all',
  assignee: 'all',
  currentStatus: 'all',
  completeness: 'all',
  page: 1,
  pageSize: 25,
  sortBy: 'original_created_at',
  sortDir: 'desc',
};

export const LeadSummaryPage: React.FC = () => {
  const qc = useQueryClient();
  const [filters, setFilters] = useState<LeadSummaryQueryFilters>(DEFAULT_FILTERS);
  const [subView, setSubView] = useState<'table' | 'assignees' | 'coverage'>('table');
  const [expandedLeadId, setExpandedLeadId] = useState<number | null>(null);
  const [isSyncMenuOpen, setIsSyncMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [refreshingLeadId, setRefreshingLeadId] = useState<string | null>(null);
  const syncMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (syncMenuRef.current && !syncMenuRef.current.contains(e.target as Node)) {
        setIsSyncMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const updateFilters = (patch: Partial<LeadSummaryQueryFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setExpandedLeadId(null);
  };

  const { data: syncStatus, refetch: refetchSync } = useQuery({
    queryKey: ['leadSummarySyncStatus'],
    queryFn: api.getLeadSummarySyncStatus,
    refetchInterval: (query) => (query.state.data?.is_running ? 4000 : 20000),
  });

  const { data: filterOptions } = useQuery({
    queryKey: ['leadSummaryFilters'],
    queryFn: api.getLeadSummaryFilters,
  });

  const { data: stats, isLoading: isStatsLoading, isError: isStatsError, error: statsError, refetch: refetchStats } = useQuery({
    queryKey: ['leadSummaryStats', filters.campaignKey, filters.assignee, filters.currentStatus, filters.completeness, filters.startDate, filters.endDate, filters.search],
    queryFn: () => api.getLeadSummaryStats(filters),
  });

  const { data: leadsData, isLoading: isLeadsLoading, isFetching: isLeadsFetching, isError: isLeadsError, error: leadsError, refetch: refetchLeads } = useQuery({
    queryKey: ['leadSummaryLeads', filters],
    queryFn: () => api.getLeadSummaryLeads(filters),
    enabled: subView === 'table',
  });

  const { data: assigneesData, isLoading: isAssigneesLoading } = useQuery({
    queryKey: ['leadSummaryAssignees', filters.campaignKey, filters.assignee, filters.startDate, filters.endDate],
    queryFn: () => api.getLeadSummaryAssignees(filters),
    enabled: subView === 'assignees',
  });

  const syncMutation = useMutation({
    mutationFn: (mode: 'INCREMENTAL' | 'FULL_BACKFILL' | 'RETRY_FAILED') =>
      api.triggerLeadSummarySync(mode),
    onSuccess: (res) => {
      setIsSyncMenuOpen(false);
      if (res.status === 'BUSY') {
        notifyToast('info', 'Lifecycle Sync Running', res.message);
      } else {
        notifyToast('success', 'Lifecycle Sync Triggered', res.message);
      }
      setTimeout(() => {
        refetchSync();
        qc.invalidateQueries({ queryKey: ['leadSummaryStats'] });
        qc.invalidateQueries({ queryKey: ['leadSummaryLeads'] });
        qc.invalidateQueries({ queryKey: ['leadSummaryFilters'] });
      }, 1500);
    },
    onError: (err: Error) => {
      notifyToast('error', 'Lifecycle Sync Failed', err.message);
    },
  });

  const handleRefreshSingleLead = async (telecrmLeadId: string) => {
    setRefreshingLeadId(telecrmLeadId);
    try {
      await api.refreshLeadSummarySingleLead(telecrmLeadId);
      notifyToast('success', 'Lead History Refreshed', `Updated TeleCRM status transitions for ${telecrmLeadId}`);
      qc.invalidateQueries({ queryKey: ['leadSummaryTimeline'] });
      qc.invalidateQueries({ queryKey: ['leadSummaryLeads'] });
      qc.invalidateQueries({ queryKey: ['leadSummaryStats'] });
      qc.invalidateQueries({ queryKey: ['leadSummarySyncStatus'] });
    } catch (err: unknown) {
      notifyToast('error', 'Refresh Failed', err instanceof Error ? err.message : 'Unable to refresh lead history.');
    } finally {
      setRefreshingLeadId(null);
    }
  };

  const handleSortChange = (col: string) => {
    if (filters.sortBy === col) {
      updateFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc', page: 1 });
    } else {
      updateFilters({ sortBy: col, sortDir: 'desc', page: 1 });
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const q = new URLSearchParams();
      if (filters.campaignKey && filters.campaignKey !== 'all') q.append('campaign_key', filters.campaignKey);
      if (filters.assignee && filters.assignee !== 'all') q.append('assignee', filters.assignee);
      if (filters.currentStatus && filters.currentStatus !== 'all') q.append('current_status', filters.currentStatus);
      if (filters.completeness && filters.completeness !== 'all') q.append('completeness', filters.completeness);
      if (filters.startDate) q.append('start_date', filters.startDate);
      if (filters.endDate) q.append('end_date', filters.endDate);
      if (filters.search) q.append('search', filters.search);
      q.append('sort_by', filters.sortBy || 'original_created_at');
      q.append('sort_dir', filters.sortDir || 'desc');

      const res = await fetch(`/api/lead-summary/export?${q.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'text/csv' },
      });
      if (!res.ok) {
        let msg = `Export failed (HTTP ${res.status})`;
        try {
          const j = await res.json();
          if (j?.detail) msg = j.detail;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="([^"]+)"/i);
      const filename = match?.[1] || 'telecrm_lead_summary.csv';

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        window.URL.revokeObjectURL(url);
      }, 1000);
      notifyToast('success', 'CSV Export Downloaded', filename);
    } catch (err: unknown) {
      notifyToast('error', 'Export Failed', err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const isRunning = Boolean(syncStatus?.is_running || syncMutation.isPending);
  const syncPill = isRunning ? 'SYNCING' : syncStatus?.status || 'IDLE';

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="tc-card p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="h-10 w-10 rounded-[10px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0 mt-0.5">
            <GitBranch className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Lead Summary
              </h2>
              <span className={PILL_BASE_CLASSES} style={getPillStyle(syncPill)}>
                {isRunning ? <RefreshCw className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                History Sync: {syncPill}
              </span>
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 leading-relaxed">
              Complete lead lifecycle, stage transition dates, and conversion performance across all TeleCRM campaigns.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] font-mono text-[var(--text-muted)]">
              <span>
                Total TeleCRM leads stored:{' '}
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {(syncStatus?.leads_total_stored ?? 0).toLocaleString()}
                </strong>
              </span>
              <span>
                Campaigns:{' '}
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {syncStatus?.campaigns_total ?? 0}
                </strong>
              </span>
              <span>
                Complete verified history:{' '}
                <strong className="text-[var(--success)] tabular-nums">
                  {(syncStatus?.complete_history_leads ?? 0).toLocaleString()} ({syncStatus?.overall_coverage_pct ?? 0}%)
                </strong>
              </span>
              <span>
                Last sync:{' '}
                <strong className="text-[var(--text-secondary)]">
                  {syncStatus?.last_successful_sync_at_ist || 'Not yet synced'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Actions: Refresh, Sync Lifecycle Dropdown, Export CSV */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              refetchSync();
              refetchStats();
              refetchLeads();
              qc.invalidateQueries({ queryKey: ['leadSummaryFilters'] });
            }}
            className="tc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          {/* Sync Menu */}
          <div className="relative" ref={syncMenuRef}>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setIsSyncMenuOpen((prev) => !prev)}
              className="tc-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <Zap className={`h-3.5 w-3.5 ${isRunning ? 'animate-spin' : ''}`} />
              {isRunning ? 'Syncing History…' : 'Sync Lifecycle'}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {isSyncMenuOpen && (
              <div
                className="absolute right-0 mt-1.5 w-64 rounded-[11px] bg-[var(--bg-card)] border border-[var(--border-strong)] z-50 overflow-hidden tc-scale-in p-1.5 space-y-0.5"
                style={{ boxShadow: 'var(--shadow-modal)' }}
              >
                <button
                  type="button"
                  onClick={() => syncMutation.mutate('INCREMENTAL')}
                  className="w-full text-left px-3 py-2 rounded-[7px] hover:bg-[var(--bg-secondary)] transition cursor-pointer"
                >
                  <div className="text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2">
                    <Zap className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Incremental Sync
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                    Fetch leads modified since last watermark &amp; retry failed
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => syncMutation.mutate('FULL_BACKFILL')}
                  className="w-full text-left px-3 py-2 rounded-[7px] hover:bg-[var(--bg-secondary)] transition cursor-pointer"
                >
                  <div className="text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2">
                    <Activity className="h-3.5 w-3.5 text-[var(--teal)]" />
                    Full All-Campaign Backfill
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                    Scan all TeleCRM campaigns &amp; statuses (resumable checkpoint)
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => syncMutation.mutate('RETRY_FAILED')}
                  className="w-full text-left px-3 py-2 rounded-[7px] hover:bg-[var(--bg-secondary)] transition cursor-pointer"
                >
                  <div className="text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2">
                    <RotateCw className="h-3.5 w-3.5 text-[var(--warning)]" />
                    Retry Pending / Failed
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                    Re-attempt leads with pending or failed history lookups
                  </p>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportCsv}
            className="tc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer disabled:opacity-50"
            title="Export ALL matching leads across all pages as CSV"
          >
            <Download className={`h-3.5 w-3.5 text-[var(--success)] ${isExporting ? 'animate-pulse' : ''}`} />
            {isExporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </div>

      {/* Warning banner when no data yet or API partial */}
      {syncStatus && (syncStatus.unavailable_history_leads > 0 || syncStatus.mismatch_leads > 0) && (
        <div className="px-4 py-3 rounded-[10px] bg-[var(--warning-bg)] border border-[var(--warning-border)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2 text-[var(--warning)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{syncStatus.unavailable_history_leads}</strong> leads have unavailable history (API error) and{' '}
              <strong>{syncStatus.mismatch_leads}</strong> leads have status mismatches flagged for review.
            </span>
          </div>
          <button
            type="button"
            onClick={() => updateFilters({ completeness: 'INCOMPLETE', page: 1 })}
            className="text-[11px] font-mono font-semibold text-[var(--text-primary)] underline cursor-pointer"
          >
            Filter Incomplete
          </button>
        </div>
      )}

      {/* Filters */}
      <LeadSummaryFilters
        filters={filters}
        options={filterOptions}
        onChange={updateFilters}
        onReset={resetFilters}
      />

      {/* API Error Handling */}
      {(isStatsError || isLeadsError) && (
        <div className="tc-card">
          <ErrorState
            title="Unable to load Lead Summary data"
            message={((statsError || leadsError) as Error | null)?.message || 'Request failed'}
            onRetry={() => {
              refetchStats();
              refetchLeads();
            }}
          />
        </div>
      )}

      {/* KPI & Duration Cards */}
      <LeadSummaryKpiCards
        stats={stats}
        isLoading={isStatsLoading}
        onStatusClick={(st) => updateFilters({ currentStatus: st, page: 1 })}
        onCompletenessClick={(co) => updateFilters({ completeness: co, page: 1 })}
      />

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)]">
          {(
            [
              { id: 'table', label: 'Lead Lifecycle Table', icon: Table2 },
              { id: 'assignees', label: 'Assignee Performance', icon: Users },
              { id: 'coverage', label: 'Sync & Coverage Audit', icon: Activity },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[var(--accent-primary)]' : ''}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-mono text-[var(--text-muted)]">
          Click any row to expand its complete chronological TeleCRM timeline
        </span>
      </div>

      {/* Main Content */}
      {subView === 'table' && (
        <LeadSummaryTable
          data={leadsData}
          isLoading={isLeadsLoading}
          isFetching={isLeadsFetching}
          sortBy={filters.sortBy || 'original_created_at'}
          sortDir={filters.sortDir || 'desc'}
          onSortChange={handleSortChange}
          page={filters.page || 1}
          pageSize={filters.pageSize || 25}
          onPageChange={(p) => updateFilters({ page: p })}
          onPageSizeChange={(s) => updateFilters({ pageSize: s, page: 1 })}
          expandedLeadId={expandedLeadId}
          onToggleExpand={(id) => setExpandedLeadId((prev) => (prev === id ? null : id))}
          onRefreshLead={handleRefreshSingleLead}
          refreshingLeadId={refreshingLeadId}
        />
      )}

      {subView === 'assignees' && (
        <LeadSummaryAssigneePanel
          data={assigneesData}
          isLoading={isAssigneesLoading}
          onSelectAssignee={(aid) => {
            updateFilters({ assignee: aid, page: 1 });
            setSubView('table');
          }}
        />
      )}

      {subView === 'coverage' && (
        <LeadSummarySyncCoveragePanel
          syncStatus={syncStatus}
          onSelectCampaign={(ck) => {
            updateFilters({ campaignKey: ck, page: 1 });
            setSubView('table');
          }}
        />
      )}
    </div>
  );
};
