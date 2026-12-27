import React from 'react';
import { Search, Filter, RotateCcw, Calendar } from 'lucide-react';
import { LeadSummaryFiltersResponse, LeadSummaryQueryFilters } from '../../types/leadSummary';

interface LeadSummaryFiltersProps {
  filters: LeadSummaryQueryFilters;
  options?: LeadSummaryFiltersResponse;
  onChange: (patch: Partial<LeadSummaryQueryFilters>) => void;
  onReset: () => void;
}

export const LeadSummaryFilters: React.FC<LeadSummaryFiltersProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const hasActiveFilters =
    (filters.campaignKey && filters.campaignKey !== 'all') ||
    (filters.assignee && filters.assignee !== 'all') ||
    (filters.currentStatus && filters.currentStatus !== 'all') ||
    (filters.completeness && filters.completeness !== 'all') ||
    Boolean(filters.startDate) ||
    Boolean(filters.endDate) ||
    Boolean(filters.search);

  return (
    <div className="tc-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11.5px] font-semibold text-[var(--text-secondary)] uppercase tracking-[0.04em]">
          <Filter className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>All-Campaign Lifecycle Filters</span>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="tc-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        {/* Search */}
        <div className="sm:col-span-2 lg:col-span-2 relative">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.search || ''}
            onChange={(e) => onChange({ search: e.target.value, page: 1 })}
            placeholder="Search lead name, email, phone, or TeleCRM ID…"
            aria-label="Search leads"
            className="tc-input w-full pl-9 pr-3 py-2 text-[12px]"
          />
        </div>

        {/* Campaign (Defaults to All Campaigns) */}
        <select
          value={filters.campaignKey || 'all'}
          onChange={(e) => onChange({ campaignKey: e.target.value, page: 1 })}
          aria-label="Filter by campaign"
          className="tc-input px-2.5 py-2 text-[12px] cursor-pointer"
        >
          <option value="all">All Campaigns ({options?.campaigns.reduce((a, c) => a + c.count, 0) ?? 0})</option>
          {options?.campaigns.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label} ({c.count})
            </option>
          ))}
        </select>

        {/* Assignee */}
        <select
          value={filters.assignee || 'all'}
          onChange={(e) => onChange({ assignee: e.target.value, page: 1 })}
          aria-label="Filter by assignee"
          className="tc-input px-2.5 py-2 text-[12px] cursor-pointer"
        >
          <option value="all">All Assignees</option>
          {options?.assignees.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label} ({a.count})
            </option>
          ))}
        </select>

        {/* Current Status */}
        <select
          value={filters.currentStatus || 'all'}
          onChange={(e) => onChange({ currentStatus: e.target.value, page: 1 })}
          aria-label="Filter by current status"
          className="tc-input px-2.5 py-2 text-[12px] cursor-pointer"
        >
          <option value="all">All Statuses</option>
          {options?.statuses.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label} ({s.count})
            </option>
          ))}
        </select>

        {/* History Completeness */}
        <select
          value={filters.completeness || 'all'}
          onChange={(e) => onChange({ completeness: e.target.value, page: 1 })}
          aria-label="Filter by history completeness"
          className="tc-input px-2.5 py-2 text-[12px] cursor-pointer"
        >
          <option value="all">All History States</option>
          <option value="VERIFIED_WITH_EVENTS">Has Verified Events</option>
          <option value="INCOMPLETE">Incomplete / Unavailable</option>
          {options?.completeness_options.map((co) => (
            <option key={co.value} value={co.value}>
              {co.label} ({co.count})
            </option>
          ))}
        </select>
      </div>

      {/* Created Date Range Row */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11.5px]">
        <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
          <Calendar className="h-3.5 w-3.5" />
          <span>Created Date (IST):</span>
        </div>
        <input
          type="date"
          value={filters.startDate || ''}
          onChange={(e) => onChange({ startDate: e.target.value || undefined, page: 1 })}
          aria-label="Lead created start date"
          className="tc-input px-2.5 py-1 text-[11.5px] font-mono"
        />
        <span className="text-[var(--text-muted)]">to</span>
        <input
          type="date"
          value={filters.endDate || ''}
          onChange={(e) => onChange({ endDate: e.target.value || undefined, page: 1 })}
          aria-label="Lead created end date"
          className="tc-input px-2.5 py-1 text-[11.5px] font-mono"
        />
        <span className="text-[10.5px] text-[var(--text-muted)] ml-auto font-mono">
          Scope defaults to ALL TeleCRM campaigns &amp; statuses (independent of dashboard selector)
        </span>
      </div>
    </div>
  );
};
