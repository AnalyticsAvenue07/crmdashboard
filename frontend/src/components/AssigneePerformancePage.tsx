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

  // Fetch summary list of assignees for current campaign & date range
  const { data: assigneesData, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['assigneesSummary', campaignId, startDate, endDate],
    queryFn: () => api.getAssignees(campaignId, startDate, endDate),
  });

  // Fetch detail for selected assignee
  const { data: assigneeDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: ['assigneeDetail', selectedAssigneeId, campaignId, startDate, endDate],
    queryFn: () => (selectedAssigneeId ? api.getAssigneeDetail(selectedAssigneeId, campaignId, startDate, endDate) : Promise.reject('No ID')),
    enabled: Boolean(selectedAssigneeId),
  });

  // Filter assignees by search text and dropdown selection
  const filteredAssignees = useMemo(() => {
    if (!assigneesData?.assignees) return [];
    return assigneesData.assignees.filter((a) => {
      // Dropdown filter
      if (filterAssignee !== 'all' && a.assignee_id !== filterAssignee) {
        return false;
      }
      // Search query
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
    <div className="space-y-6">
      {/* Top Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#12151D] border border-[#242938] rounded-[6px] p-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[6px] bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 flex items-center justify-center text-[#5B8DEF]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#E8EAED] uppercase tracking-wide">
              Assignee Performance Analytics
            </h2>
            <p className="text-xs text-[#8A8F9C]">
              Individual lead ownership, live status conversion, and Created-On cohorts across team members.
            </p>
          </div>
        </div>

        {/* View Switcher and Search */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Global Assignee Filter Dropdown (Section 29) */}
          <div className="flex items-center gap-1.5 bg-[#1A1E29] border border-[#242938] rounded-[4px] px-2 py-1 text-xs">
            <Filter className="h-3.5 w-3.5 text-[#8A8F9C]" />
            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              className="bg-transparent text-[#E8EAED] text-xs outline-none cursor-pointer pr-2 font-mono"
            >
              <option value="all" className="bg-[#12151D] text-[#E8EAED]">
                All Assignees ({assigneesData?.total_assignees || 0})
              </option>
              {(assigneesData?.assignees || []).map((a) => (
                <option key={a.assignee_id} value={a.assignee_id} className="bg-[#12151D] text-[#E8EAED]">
                  {a.assignee_name} ({a.total_leads} leads)
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#8A8F9C] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search assignee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#1A1E29] border border-[#242938] rounded-[4px] pl-8 pr-3 py-1 text-xs text-[#E8EAED] placeholder-[#565B68] outline-none focus:border-[#5B8DEF] w-40 sm:w-48"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A8F9C] hover:text-[#E8EAED]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* View Mode Buttons */}
          <div className="flex items-center bg-[#1A1E29] border border-[#242938] rounded-[4px] p-0.5 text-xs">
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-[3px] font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs ${
                viewMode === 'table'
                  ? 'bg-[#5B8DEF] text-[#0B0E14]'
                  : 'text-[#8A8F9C] hover:text-[#E8EAED]'
              }`}
              title="Full Matrix Table View"
            >
              <Table className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 rounded-[3px] font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs ${
                viewMode === 'cards'
                  ? 'bg-[#5B8DEF] text-[#0B0E14]'
                  : 'text-[#8A8F9C] hover:text-[#E8EAED]'
              }`}
              title="Card Grid View"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cards</span>
            </button>
            <button
              onClick={() => setViewMode('compare')}
              className={`px-2.5 py-1 rounded-[3px] font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs ${
                viewMode === 'compare'
                  ? 'bg-[#5B8DEF] text-[#0B0E14]'
                  : 'text-[#8A8F9C] hover:text-[#E8EAED]'
              }`}
              title="Comparative Throughput View"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Compare</span>
            </button>
          </div>

          {/* Export Button */}
          <ExportButton
            reportType="assignees"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            assigneeId={filterAssignee !== 'all' ? filterAssignee : undefined}
            label={filterAssignee !== 'all' ? 'Export Assignee ▾' : 'Export Assignees ▾'}
            buttonSize="sm"
          />

          {/* Refresh Button */}
          <button
            onClick={() => refetch()}
            className="p-1.5 rounded-[4px] bg-[#1A1E29] hover:bg-[#242938] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
            title="Refresh Assignee Data"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Reconciliation Banner (Section 36) */}
      <AssigneeReconciliationBanner
        reconciliation={assigneesData?.reconciliation}
        totalUniqueLeads={assigneesData?.campaign_unique_leads || 0}
        dataAsOf={assigneesData?.data_as_of || 'Live IST'}
      />

      {/* Main View Mode Area */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-[#12151D] border border-[#242938] rounded-[6px] space-y-2">
          <div className="h-6 w-6 rounded-full border-2 border-[#5B8DEF] border-t-transparent animate-spin" />
          <span className="text-xs text-[#8A8F9C] font-mono">Aggregating live assignee performance...</span>
        </div>
      ) : filteredAssignees.length === 0 ? (
        <div className="p-8 text-center bg-[#12151D] border border-[#242938] rounded-[6px] text-[#8A8F9C] text-xs font-mono">
          No assignees found matching the current search or filter criteria.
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

      {/* Slide-over Assignee Detail View (Sections 11 - 28) */}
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
