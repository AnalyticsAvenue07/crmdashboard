import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { AssigneeReconciliationBanner } from './AssigneeReconciliationBanner';
import { AssigneeSummaryTable } from './AssigneeSummaryTable';
import { AssigneeCards } from './AssigneeCards';
import { AssigneeComparisonView } from './AssigneeComparisonView';
import { AssigneeDetailDrawer } from './AssigneeDetailDrawer';
import { Users, Table, LayoutGrid, BarChart2, Search, Filter, RefreshCw, X } from 'lucide-react';
import { ExportButton } from './ExportButton';
import { EmptyState, Skeleton } from './ui/Primitives';

interface Props {
  campaignId?: string;
  startDate?: string;
  endDate?: string;
  selectedAssigneeId?: string | null;
  onSelectAssignee: (assigneeId: string | null) => void;
  onDrilldown: (params: {
    assignee: string;
    currentStatus?: string;
    cohortDate?: string;
    transitionFrom?: string;
    transitionTo?: string;
    title?: string;
  }) => void;
}

export const AssigneePerformancePage: React.FC<Props> = ({
  campaignId,
  startDate,
  endDate,
  selectedAssigneeId,
  onSelectAssignee,
  onDrilldown,
}) => {
  const [viewMode, setViewMode] = useState<'table' | 'cards' | 'compare'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAssignee, setFilterAssignee] = useState<string>('all');

  const { data: assigneesData, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['assigneesSummary', campaignId, startDate, endDate],
    queryFn: () => api.getAssignees(campaignId, startDate, endDate),
  });

  const { data: assigneeDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: ['assigneeDetail', selectedAssigneeId, campaignId, startDate, endDate],
    queryFn: () =>
      selectedAssigneeId
        ? api.getAssigneeDetail(selectedAssigneeId, campaignId, startDate, endDate)
        : Promise.reject('No ID'),
    enabled: Boolean(selectedAssigneeId),
  });

  const filteredAssignees = useMemo(() => {
    if (!assigneesData?.assignees) return [];
    return assigneesData.assignees.filter((a) => {
      if (filterAssignee !== 'all' && a.assignee_id !== filterAssignee) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = a.assignee_name.toLowerCase().includes(q);
        const matchesId = (a.telecrm_assignee_id || '').toLowerCase().includes(q);
        return matchesName || matchesId;
      }
      return true;
    });
  }, [assigneesData?.assignees, filterAssignee, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="tc-card p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-[10px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
              Assignee Performance Analytics
            </h2>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
              Individual lead ownership, live status conversion, and Created-On cohorts across team
              members.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Assignee Dropdown Filter */}
          <div className="flex items-center gap-1.5 bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] px-2.5 py-1.5 text-[12px]">
            <Filter className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              aria-label="Filter by assignee"
              className="bg-transparent text-[var(--text-primary)] text-[12px] outline-none cursor-pointer pr-1 font-mono"
            >
              <option value="all" className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                All Assignees ({assigneesData?.total_assignees || 0})
              </option>
              {(assigneesData?.assignees || []).map((a) => (
                <option
                  key={a.assignee_id}
                  value={a.assignee_id}
                  className="bg-[var(--bg-card)] text-[var(--text-primary)]"
                >
                  {a.assignee_name} ({a.total_leads} leads)
                </option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search assignee…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="tc-input pl-8 pr-7 py-1.5 text-[12px] w-44 sm:w-52"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* View Mode Segmented Switch */}
          <div
            className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] p-0.5 text-[11.5px]"
            role="group"
            aria-label="Assignee view mode"
          >
            {(
              [
                { id: 'table', label: 'Table', icon: Table },
                { id: 'cards', label: 'Cards', icon: LayoutGrid },
                { id: 'compare', label: 'Compare', icon: BarChart2 },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`px-2.5 py-1 rounded-[6px] font-medium transition flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[var(--accent-primary)]' : ''}`} />
                  <span className="hidden sm:inline">{mode.label}</span>
                </button>
              );
            })}
          </div>

          <ExportButton
            reportType="assignees"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            assigneeId={filterAssignee !== 'all' ? filterAssignee : undefined}
            label={filterAssignee !== 'all' ? 'Export Assignee' : 'Export Assignees'}
            buttonSize="sm"
          />

          <button
            type="button"
            onClick={() => refetch()}
            aria-label="Refresh assignee data"
            className="tc-btn-secondary p-1.5 cursor-pointer"
            title="Refresh Assignee Data"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Reconciliation Banner */}
      <AssigneeReconciliationBanner
        reconciliation={assigneesData?.reconciliation}
        totalUniqueLeads={assigneesData?.campaign_unique_leads || 0}
        dataAsOf={assigneesData?.data_as_of || 'Live IST'}
      />

      {/* View Mode Content */}
      {isLoading ? (
        <div className="tc-card p-6 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-[8px]" />
          ))}
        </div>
      ) : filteredAssignees.length === 0 ? (
        <div className="tc-card">
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No assignees found"
            description="No assignees match the current search or filter criteria."
          />
        </div>
      ) : viewMode === 'table' ? (
        <AssigneeSummaryTable
          assignees={filteredAssignees}
          campaignUniqueLeads={assigneesData?.campaign_unique_leads || 0}
          onSelectAssignee={onSelectAssignee}
          onDrilldown={onDrilldown}
        />
      ) : viewMode === 'cards' ? (
        <AssigneeCards
          assignees={filteredAssignees}
          onSelectAssignee={onSelectAssignee}
          onDrilldown={onDrilldown}
        />
      ) : (
        <AssigneeComparisonView
          assignees={filteredAssignees}
          campaignUniqueLeads={assigneesData?.campaign_unique_leads || 0}
          onSelectAssignee={onSelectAssignee}
        />
      )}

      {/* Assignee Detail Drawer */}
      <AssigneeDetailDrawer
        isOpen={Boolean(selectedAssigneeId)}
        assigneeDetail={assigneeDetail}
        isLoading={isDetailLoading}
        onClose={() => onSelectAssignee(null)}
        onDrilldown={onDrilldown}
        campaignId={campaignId}
        startDate={startDate}
        endDate={endDate}
      />
    </div>
  );
};
