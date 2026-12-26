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
import { Leaf, ShieldCheck, Sparkles, RefreshCw, Zap, Calendar, AlertCircle } from 'lucide-react';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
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

  // Date state: will initialize dynamically from earliest organic lead date
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(getTodayIST());

  // Drilldown Modal state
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

  // Single Lead Detail state
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Queries
  const { data: summary, refetch: refetchSummary, isLoading: isSummaryLoading } = useQuery({
    queryKey: ['organic-summary', startDate, endDate],
    queryFn: () => api.getOrganicSummary(startDate || undefined, endDate || undefined),
  });

  // Dynamically set start date when earliest organic date is retrieved
  useEffect(() => {
    if (summary && !startDate && summary.date_range?.start_date) {
      setStartDate(summary.date_range.start_date);
    }
  }, [summary, startDate]);

  const { data: cohortMatrix, isLoading: isCohortLoading } = useQuery({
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

  // Drilldown Leads Query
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

  // Single Lead Detail Query
  const { data: leadDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: ['organic-lead-detail', selectedLeadId],
    queryFn: () => (selectedLeadId ? api.getOrganicLeadDetail(selectedLeadId) : Promise.reject('No ID')),
    enabled: isDetailOpen && selectedLeadId !== null,
  });

  // Manual Organic Sync Mutation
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

  const handleRefreshAll = () => {
    qc.invalidateQueries({ queryKey: ['organic-summary'] });
    qc.invalidateQueries({ queryKey: ['organic-cohorts'] });
    qc.invalidateQueries({ queryKey: ['organic-status-distribution'] });
    qc.invalidateQueries({ queryKey: ['organic-reconciliation'] });
    qc.invalidateQueries({ queryKey: ['organic-sync-status'] });
  };

  // Preset Date Handlers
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

  // Matrix Cell Drilldown (disabled for read-only Assignee role)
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
    <div className="space-y-6">
      {/* Top Banner & Context */}
      <div className="rounded-[8px] p-4 bg-[#12151D] border border-[#242938] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              <Leaf className="h-3.5 w-3.5" />
              LIVE TELECRM
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-[4px] bg-[#1A1E29] border border-[#242938] text-[#3DD68C]">
              Organic Lead = YES
            </span>
            <span className="text-[11px] text-[#8A8F9C] font-mono">
              Data As Of: <strong className="text-[#E8EAED]">{summary?.data_as_of || 'Live'}</strong>
            </span>
          </div>

          <h2 className="text-lg font-bold text-[#E8EAED] uppercase tracking-tight mt-1.5 flex items-center gap-2">
            ORGANIC LEADS INTELLIGENCE
          </h2>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Independent TeleCRM organic intelligence module. Completely isolated from campaign filters.
          </p>
        </div>

        {/* Date Filter & Preset Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#1A1E29] border border-[#242938] rounded-[6px] p-0.5 text-xs">
            <button
              onClick={() => handleDatePreset('all')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#202533] transition text-[11px] font-mono"
            >
              Earliest–Today
            </button>
            <button
              onClick={() => handleDatePreset('30d')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#202533] transition text-[11px] font-mono"
            >
              30D
            </button>
            <button
              onClick={() => handleDatePreset('14d')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#202533] transition text-[11px] font-mono"
            >
              14D
            </button>
            <button
              onClick={() => handleDatePreset('7d')}
              className="px-2 py-1 rounded-[4px] text-[#8A8F9C] hover:text-[#E8EAED] hover:bg-[#202533] transition text-[11px] font-mono"
            >
              7D
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-[#1A1E29] border border-[#242938] rounded-[6px] px-2.5 py-1 text-xs text-[#8A8F9C] font-mono">
            <Calendar className="h-3 w-3 text-[#3DD68C]" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-[#E8EAED] focus:outline-none text-[11px]"
            />
            <span>→</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-[#E8EAED] focus:outline-none text-[11px]"
            />
          </div>

          {/* Export Organic Button */}
          <ExportButton
            reportType="organic"
            startDate={startDate || undefined}
            endDate={endDate || undefined}
            label="Export Organic ▾"
            buttonSize="sm"
          />

          {/* Sync Organic Button (Hidden for read-only Assignee) */}
          {!readOnly && (
            <button
              onClick={() => syncMutation.mutate()}
              disabled={isSyncing}
              className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#3DD68C] hover:bg-[#32b575] disabled:opacity-50 text-[#0B0E14] text-[11px] font-semibold transition cursor-pointer font-sans"
              title="Trigger live TeleCRM Organic Leads synchronization"
            >
              <Zap className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync Organic'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Section */}
      <OrganicKpiCards summary={summary} onStatusClick={handleStatusCardClick} />

      {/* Reconciliation Panel Section */}
      <OrganicReconciliationPanel
        reconciliation={reconciliation}
        onRefresh={refetchRecon}
        isLoading={isReconLoading}
      />

      {/* Visualizations: Donut & Bar Charts */}
      <OrganicStatusVisuals
        data={statusDist}
        onStatusClick={handleStatusCardClick}
        isLoading={isStatusDistLoading}
      />

      {/* Creation Over Time Cohort Trend Chart */}
      {cohortMatrix && cohortMatrix.created_over_time && (
        <OrganicCohortTrendChart
          trend={cohortMatrix.created_over_time}
          onDateClick={(d) => handleCohortCellClick({ cohortDate: d })}
        />
      )}

      {/* Primary Created-On Cohort Status Matrix Table */}
      <OrganicCohortMatrixTable
        matrix={cohortMatrix}
        onCellClick={handleCohortCellClick}
        startDate={startDate}
        endDate={endDate}
      />

      {/* Drilldown Leads Modal */}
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

      {/* Single Lead Detail Drawer */}
      <OrganicLeadDetailDrawer
        isOpen={isDetailOpen}
        lead={leadDetail}
        isLoading={isDetailLoading}
        onClose={() => setIsDetailOpen(false)}
      />
    </div>
  );
};
