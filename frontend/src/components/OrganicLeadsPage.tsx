import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { OrganicKpiCards } from './OrganicKpiCards';
import { OrganicCohortMatrixTable } from './OrganicCohortMatrixTable';
import { OrganicStatusVisuals } from './OrganicStatusVisuals';
import { OrganicCohortTrendChart } from './OrganicCohortTrendChart';
import { OrganicReconciliationPanel } from './OrganicReconciliationPanel';
import { OrganicLeadDrilldownModal } from './OrganicLeadDrilldownModal';
import { OrganicLeadDetailDrawer } from './OrganicLeadDetailDrawer';
import { Leaf, Zap, Calendar } from 'lucide-react';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface OrganicLeadsPageProps {
  onSyncOrganic?: () => void;
  isSyncing?: boolean;
  readOnly?: boolean;
}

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

export const OrganicLeadsPage: React.FC<OrganicLeadsPageProps> = ({ readOnly = false }) => {
  const qc = useQueryClient();

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(getTodayIST());

  const [isDrilldownOpen, setIsDrilldownOpen] = useState(false);
  const [drilldownTitle, setDrilldownTitle] = useState('');
  const [drilldownSubtitle, setDrilldownSubtitle] = useState('');
  const [drilldownParams, setDrilldownParams] = useState<{
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
  }>({});
  const [drilldownSearch, setDrilldownSearch] = useState('');
  const [drilldownPage, setDrilldownPage] = useState(1);

  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const { data: summary } = useQuery({
    queryKey: ['organic-summary', startDate, endDate],
    queryFn: () => api.getOrganicSummary(startDate || undefined, endDate || undefined),
  });

  useEffect(() => {
    if (summary && !startDate && summary.date_range?.start_date) {
      setStartDate(summary.date_range.start_date);
    }
  }, [summary, startDate]);

  const { data: cohortMatrix } = useQuery({
    queryKey: ['organic-cohorts', startDate, endDate],
    queryFn: () => api.getOrganicCohorts(startDate || undefined, endDate || undefined),
  });

  const { data: statusDist, isLoading: isStatusDistLoading } = useQuery({
    queryKey: ['organic-status-distribution'],
    queryFn: () => api.getOrganicStatusDistribution(),
  });

  const { data: reconciliation, refetch: refetchRecon, isLoading: isReconLoading } = useQuery({
    queryKey: ['organic-reconciliation'],
    queryFn: () => api.getOrganicReconciliation(),
  });

  const { data: syncStatus, refetch: refetchSyncStatus } = useQuery({
    queryKey: ['organic-sync-status'],
    queryFn: () => api.getOrganicSyncStatus(),
    refetchInterval: 15000,
  });

  const { data: drilldownLeads, isLoading: isDrilldownLoading } = useQuery({
    queryKey: ['organic-drilldown-leads', drilldownParams, drilldownSearch, drilldownPage],
    queryFn: () =>
      api.getOrganicLeads({
        ...drilldownParams,
        search: drilldownSearch || undefined,
        page: drilldownPage,
        pageSize: 25,
      }),
    enabled: isDrilldownOpen,
  });

  const { data: leadDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: ['organic-lead-detail', selectedLeadId],
    queryFn: () => (selectedLeadId ? api.getOrganicLeadDetail(selectedLeadId) : Promise.reject('No ID')),
    enabled: isDetailOpen && selectedLeadId !== null,
  });

  const syncMutation = useMutation({
    mutationFn: () => api.triggerOrganicSync(false),
    onSuccess: () => {
      setTimeout(() => {
        refetchSyncStatus();
        qc.invalidateQueries({ queryKey: ['organic-summary'] });
        qc.invalidateQueries({ queryKey: ['organic-cohorts'] });
        qc.invalidateQueries({ queryKey: ['organic-status-distribution'] });
        qc.invalidateQueries({ queryKey: ['organic-reconciliation'] });
        qc.invalidateQueries({ queryKey: ['organic-drilldown-leads'] });
      }, 1500);
    },
  });

  const handleDatePreset = (preset: 'all' | '30d' | '14d' | '7d') => {
    const today = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    if (preset === 'all' && summary?.date_range?.start_date) {
      setStartDate(summary.date_range.start_date);
      setEndDate(getTodayIST());
    } else if (preset === '30d') {
      const d = new Date();
      d.setDate(today.getDate() - 30);
      setStartDate(fmt(d));
      setEndDate(getTodayIST());
    } else if (preset === '14d') {
      const d = new Date();
      d.setDate(today.getDate() - 14);
      setStartDate(fmt(d));
      setEndDate(getTodayIST());
    } else if (preset === '7d') {
      const d = new Date();
      d.setDate(today.getDate() - 7);
      setStartDate(fmt(d));
      setEndDate(getTodayIST());
    }
  };

  const handleCohortCellClick = (params: { cohortDate?: string; currentStatus?: string }) => {
    if (readOnly) return;
    const { cohortDate, currentStatus: status } = params;
    if (cohortDate && status) {
      setDrilldownTitle(`${status} (Created ${cohortDate})`);
      setDrilldownSubtitle(`Organic leads created on ${cohortDate} currently in status '${status}'`);
      setDrilldownParams({ cohortDate, currentStatus: status });
    } else if (cohortDate) {
      setDrilldownTitle(`Created on ${cohortDate}`);
      setDrilldownSubtitle(`All organic leads created on ${cohortDate}`);
      setDrilldownParams({ cohortDate });
    } else if (status) {
      setDrilldownTitle(`${status} Organic Leads`);
      setDrilldownSubtitle(`All organic leads currently in status '${status}'`);
      setDrilldownParams({ currentStatus: status });
    } else {
      setDrilldownTitle('All Organic Leads');
      setDrilldownSubtitle('All live TeleCRM leads where Organic Lead is enabled');
      setDrilldownParams({});
    }
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleStatusCardClick = (status: string) => {
    if (readOnly) return;
    if (!status) {
      setDrilldownTitle('All Organic Leads');
      setDrilldownSubtitle('Live TeleCRM leads where Organic Lead is enabled');
      setDrilldownParams({});
    } else {
      setDrilldownTitle(`${status} Organic Leads`);
      setDrilldownSubtitle(`Current Organic Leads in status '${status}'`);
      setDrilldownParams({ currentStatus: status });
    }
    setDrilldownSearch('');
    setDrilldownPage(1);
    setIsDrilldownOpen(true);
  };

  const handleLeadClick = (leadId: number) => {
    setSelectedLeadId(leadId);
    setIsDetailOpen(true);
  };

  const isSyncing = syncMutation.isPending || syncStatus?.status === 'SYNCING';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="tc-card relative overflow-hidden p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div
          className="absolute inset-0 pointer-events-none"
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(ellipse 50% 100% at 5% 0%, rgba(52, 211, 153, 0.08), transparent 65%)',
          }}
        />
        <div className="relative z-10">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              <Leaf className="h-3 w-3" />
              LIVE TELECRM
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-[5px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-[var(--success)]">
              Organic Lead = YES
            </span>
            <span className="text-[11px] text-[var(--text-muted)] font-mono">
              Data As Of:{' '}
              <strong className="text-[var(--text-primary)]">{summary?.data_as_of || 'Live'}</strong>
            </span>
          </div>

          <h2 className="text-[18px] font-semibold text-[var(--text-primary)] tracking-[-0.02em] mt-2">
            Organic Leads Intelligence
          </h2>
          <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
            Independent TeleCRM organic intelligence module. Completely isolated from campaign
            filters.
          </p>
        </div>

        {/* Date Filter & Controls */}
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] p-0.5 text-[11px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: '30d', label: '30D' },
                { id: '14d', label: '14D' },
                { id: '7d', label: '7D' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleDatePreset(p.id)}
                className="px-2.5 py-1 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition font-medium cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] px-2.5 py-1.5 text-[11.5px] text-[var(--text-muted)] font-mono">
            <Calendar className="h-3.5 w-3.5 text-[var(--success)] shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Organic start date"
              className="bg-transparent text-[var(--text-primary)] focus:outline-none text-[11.5px]"
            />
            <span>→</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="Organic end date"
              className="bg-transparent text-[var(--text-primary)] focus:outline-none text-[11.5px]"
            />
          </div>

          <ExportButton
            reportType="organic"
            startDate={startDate || undefined}
            endDate={endDate || undefined}
            label="Export Organic"
            buttonSize="sm"
          />

          {!readOnly && (
            <button
              type="button"
              onClick={() => syncMutation.mutate()}
              disabled={isSyncing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[#070B14] text-[11.5px] font-semibold transition cursor-pointer disabled:opacity-55 hover:brightness-105"
              style={{
                background: 'linear-gradient(180deg, #42DF9F 0%, #2EC48A 100%)',
                boxShadow:
                  '0 1px 0 rgba(255,255,255,0.25) inset, 0 4px 14px -4px rgba(52,211,153,0.45)',
              }}
              title="Trigger live TeleCRM Organic Leads synchronization"
            >
              <Zap className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing…' : 'Sync Organic'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <OrganicKpiCards summary={summary} onStatusClick={handleStatusCardClick} />

      {/* Reconciliation Panel */}
      <OrganicReconciliationPanel
        reconciliation={reconciliation}
        onRefresh={refetchRecon}
        isLoading={isReconLoading}
      />

      {/* Visualizations */}
      <OrganicStatusVisuals
        data={statusDist}
        onStatusClick={handleStatusCardClick}
        isLoading={isStatusDistLoading}
      />

      {/* Trend Chart */}
      {cohortMatrix && cohortMatrix.created_over_time && (
        <OrganicCohortTrendChart
          trend={cohortMatrix.created_over_time}
          onDateClick={(d) => handleCohortCellClick({ cohortDate: d })}
        />
      )}

      {/* Primary Cohort Status Matrix */}
      <OrganicCohortMatrixTable
        matrix={cohortMatrix}
        onCellClick={handleCohortCellClick}
        startDate={startDate}
        endDate={endDate}
      />

      {/* Drilldown Modal */}
      <OrganicLeadDrilldownModal
        isOpen={isDrilldownOpen}
        title={drilldownTitle}
        subtitle={drilldownSubtitle}
        leads={drilldownLeads}
        isLoading={isDrilldownLoading}
        page={drilldownPage}
        onPageChange={setDrilldownPage}
        search={drilldownSearch}
        onSearchChange={setDrilldownSearch}
        onLeadClick={handleLeadClick}
        onClose={() => setIsDrilldownOpen(false)}
        drilldownParams={drilldownParams}
      />

      {/* Lead Detail Drawer */}
      <OrganicLeadDetailDrawer
        isOpen={isDetailOpen}
        lead={leadDetail}
        isLoading={isDetailLoading}
        onClose={() => setIsDetailOpen(false)}
      />
    </div>
  );
};
