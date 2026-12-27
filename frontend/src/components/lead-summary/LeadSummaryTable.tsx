import React from 'react';
import {
  ChevronRight,
  ChevronDown,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  AlertTriangle,
  ShieldCheck,
  Repeat,
  Inbox,
} from 'lucide-react';
import { DurationMetric, LeadSummaryItem, PaginatedLeadSummary } from '../../types/leadSummary';
import { getPillStyle, getStatusColor, PILL_BASE_CLASSES } from '../../tokens';
import { CopyButton, EmptyState, Skeleton } from '../ui/Primitives';
import { LeadLifecycleTimelinePanel } from './LeadLifecycleTimelinePanel';

interface LeadSummaryTableProps {
  data?: PaginatedLeadSummary;
  isLoading: boolean;
  isFetching: boolean;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onSortChange: (col: string) => void;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  expandedLeadId: number | null;
  onToggleExpand: (id: number) => void;
  onRefreshLead?: (telecrmLeadId: string) => void;
  refreshingLeadId?: string | null;
}

function renderDateCell(istStr?: string | null, count = 0, source?: string) {
  if (!istStr) {
    return <span className="text-[var(--text-disabled)] font-mono text-[11px]">—</span>;
  }
  const [datePart, timePart] = istStr.split(', ');
  const isFromCreated = source === 'LEAD_CREATED_ON';
  return (
    <div className="leading-tight" title={isFromCreated ? `${istStr} (Source: Lead Creation timestamp)` : istStr}>
      <div className="flex items-center gap-1 whitespace-nowrap">
        <span className="font-mono text-[11px] text-[var(--text-primary)] tabular-nums">{datePart}</span>
        {count > 1 && (
          <span
            className="inline-flex items-center gap-0.5 text-[9px] font-mono px-1 rounded-[3px] bg-[var(--violet-bg)] text-[var(--violet)]"
            title={`${count} occurrences — showing first verified transition`}
          >
            <Repeat className="h-2.5 w-2.5" />
            {count}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 text-[10px] font-mono text-[var(--text-muted)] whitespace-nowrap mt-0.5">
        <span>{timePart ? timePart.replace(' IST', '') : ''}</span>
        {isFromCreated && (
          <span className="text-[9px] text-[#8BB3FA]" title="Derived from lead created_on (no separate → Fresh event)">
            •cr
          </span>
        )}
      </div>
    </div>
  );
}

function renderDurationCell(metric?: DurationMetric | null) {
  if (!metric) {
    return <span className="text-[var(--text-disabled)] font-mono text-[11px]">—</span>;
  }
  const tooltip = [
    `Elapsed: ${metric.elapsed_days.toFixed(1)} days (${metric.human_readable || ''})`,
    metric.calendar_days !== null && metric.calendar_days !== undefined ? `Calendar days (IST): ${metric.calendar_days}` : null,
    metric.note || null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div className="leading-tight whitespace-nowrap" title={tooltip}>
      <span className="font-mono text-[11.5px] font-semibold text-[var(--text-primary)] tabular-nums block">
        {metric.elapsed_days.toFixed(1)} d
      </span>
      <span className="font-mono text-[10px] text-[var(--text-muted)] block max-w-[120px] truncate">
        {metric.human_readable || ''}
      </span>
    </div>
  );
}

function renderCompletenessBadge(item: LeadSummaryItem) {
  const c = item.history_completeness;
  let pillType: string = 'muted';
  let label = c;
  if (c === 'COMPLETE') {
    pillType = 'positive';
    label = 'Complete';
  } else if (c === 'PARTIAL') {
    pillType = 'warning';
    label = 'Partial';
  } else if (c === 'MISMATCH') {
    pillType = 'negative';
    label = 'Mismatch';
  } else if (c === 'NO_TRANSITIONS_RECORDED') {
    pillType = 'muted';
    label = 'No Events';
  } else if (c === 'UNAVAILABLE') {
    pillType = 'negative';
    label = 'Unavailable';
  } else if (c === 'NOT_SYNCED') {
    pillType = 'neutral';
    label = 'Not Synced';
  }

  return (
    <div className="space-y-1">
      <span className={PILL_BASE_CLASSES} style={getPillStyle(pillType)}>
        {c === 'COMPLETE' ? (
          <ShieldCheck className="h-3 w-3" />
        ) : c === 'UNAVAILABLE' || c === 'MISMATCH' || c === 'PARTIAL' ? (
          <AlertTriangle className="h-3 w-3" />
        ) : null}
        {label}
      </span>
      <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--text-muted)] whitespace-nowrap">
        <span>{item.total_status_events} ev</span>
        {item.out_of_order_flag && (
          <span className="text-[var(--warning)]" title="Out-of-order timestamp anomaly detected">
            •order
          </span>
        )}
      </div>
    </div>
  );
}

export const LeadSummaryTable: React.FC<LeadSummaryTableProps> = ({
  data,
  isLoading,
  isFetching,
  sortBy,
  sortDir,
  onSortChange,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  expandedLeadId,
  onToggleExpand,
  onRefreshLead,
  refreshingLeadId,
}) => {
  const SortHeader: React.FC<{ label: string; col: string; className?: string }> = ({
    label,
    col,
    className = '',
  }) => {
    const active = sortBy === col;
    return (
      <th
        scope="col"
        className={`px-3 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] whitespace-nowrap select-none cursor-pointer hover:text-[var(--text-primary)] transition-colors ${className}`}
        onClick={() => onSortChange(col)}
      >
        <div className="inline-flex items-center gap-1">
          <span>{label}</span>
          {active ? (
            sortDir === 'asc' ? (
              <ArrowUp className="h-3 w-3 text-[var(--accent-primary)]" />
            ) : (
              <ArrowDown className="h-3 w-3 text-[var(--accent-primary)]" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 opacity-35" />
          )}
        </div>
      </th>
    );
  };

  if (isLoading && !data) {
    return (
      <div className="tc-card p-5 space-y-2.5">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-[7px]" />
        ))}
      </div>
    );
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.total_pages ?? 1;
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(total, page * pageSize);

  return (
    <div className="tc-card overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        <div className="flex items-center gap-2 font-mono text-[var(--text-secondary)]">
          <span className="tabular-nums">
            Showing <strong className="text-[var(--text-primary)]">{startRow}–{endRow}</strong> of{' '}
            <strong className="text-[var(--text-primary)]">{total.toLocaleString()}</strong> leads
          </span>
          {isFetching && (
            <span className="text-[#8BB3FA] text-[10.5px] inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)] animate-pulse" />
              Updating…
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[var(--text-muted)] text-[11px]">Rows / page:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
            className="tc-input px-2 py-1 text-[11px] font-mono cursor-pointer"
          >
            {[5, 25, 50, 100].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title="No matching lifecycle records"
          description="Try widening your filters, or run 'Full Backfill' above to ingest all accessible TeleCRM campaigns and historical STATUS_CHANGE events."
        />
      ) : (
        <div className="overflow-x-auto max-h-[680px]">
          <table className="w-full border-collapse text-left min-w-[2400px]">
            {/* Grouped Super Header Row */}
            <thead className="sticky top-0 z-20 bg-[var(--bg-nav)]">
              <tr className="border-b border-[var(--border-subtle)] text-[10px] font-mono uppercase tracking-[0.06em]">
                <th
                  colSpan={7}
                  className="px-3 py-2 text-[#8BB3FA] bg-[#0C1428] border-r border-[var(--border-default)] sticky left-0 z-30"
                >
                  1. Lead Information
                </th>
                <th
                  colSpan={6}
                  className="px-3 py-2 text-[var(--teal)] bg-[#0B1722] border-r border-[var(--border-default)]"
                >
                  2. Stage Dates (Asia/Kolkata · First Verified)
                </th>
                <th
                  colSpan={7}
                  className="px-3 py-2 text-[var(--violet)] bg-[#141226] border-r border-[var(--border-default)]"
                >
                  3. Conversion Durations (Elapsed Days)
                </th>
                <th colSpan={2} className="px-3 py-2 text-[var(--warning)] bg-[#191613]">
                  4. Data Quality
                </th>
              </tr>

              {/* Sortable Column Headers */}
              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-nav)]">
                <th className="px-2 py-2.5 w-9 sticky left-0 z-30 bg-[var(--bg-nav)]" aria-label="Expand" />
                <SortHeader
                  label="Lead Name"
                  col="name"
                  className="sticky left-9 z-30 bg-[var(--bg-nav)] min-w-[190px] border-r border-[var(--border-subtle)]"
                />
                <SortHeader label="Contact (Email / Phone)" col="email" className="min-w-[190px]" />
                <SortHeader label="Campaign" col="campaign_name" className="min-w-[200px]" />
                <SortHeader label="Assignee" col="assignee_name" className="min-w-[130px]" />
                <SortHeader label="Current Status" col="current_status" className="min-w-[155px]" />
                <SortHeader
                  label="Created Date"
                  col="original_created_at"
                  className="min-w-[120px] border-r border-[var(--border-default)]"
                />

                {/* Stage Dates */}
                <SortHeader label="Fresh Lead" col="fresh_lead_at" className="min-w-[115px]" />
                <SortHeader label="Pres. Scheduled" col="pres_scheduled_at" className="min-w-[115px]" />
                <SortHeader label="Pres. Done" col="pres_done_at" className="min-w-[115px]" />
                <SortHeader label="Fees Pending" col="fee_pending_at" className="min-w-[115px]" />
                <SortHeader label="Won" col="won_at" className="min-w-[110px]" />
                <SortHeader
                  label="Lost"
                  col="lost_at"
                  className="min-w-[110px] border-r border-[var(--border-default)]"
                />

                {/* Conversion Durations */}
                <SortHeader label="Fresh → Sched" col="dur_fresh_to_pres_sched" className="min-w-[110px]" />
                <SortHeader label="Fresh → Done" col="dur_fresh_to_pres_done" className="min-w-[110px]" />
                <SortHeader label="Sched → Done" col="dur_pres_sched_to_done" className="min-w-[110px]" />
                <SortHeader label="Done → Fee" col="dur_pres_done_to_fee_pending" className="min-w-[110px]" />
                <SortHeader label="Sched → Fee" col="dur_pres_sched_to_fee_pending" className="min-w-[110px]" />
                <SortHeader label="Fee → Won" col="dur_fee_pending_to_won" className="min-w-[105px]" />
                <SortHeader
                  label="Created → Won"
                  col="dur_created_to_won"
                  className="min-w-[115px] border-r border-[var(--border-default)]"
                />

                {/* Data Quality */}
                <SortHeader label="History Status" col="history_completeness" className="min-w-[130px]" />
                <SortHeader label="Last Sync" col="last_history_synced_at" className="min-w-[125px]" />
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--border-subtle)] text-[12px]">
              {items.map((item) => {
                const isExpanded = expandedLeadId === item.id;
                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={() => onToggleExpand(item.id)}
                      className={`group cursor-pointer transition-colors ${
                        isExpanded
                          ? 'bg-[var(--accent-subtle)]'
                          : 'hover:bg-[var(--bg-secondary)]/75'
                      }`}
                    >
                      {/* Expand Chevron (sticky) */}
                      <td className="px-2 py-3 sticky left-0 z-10 bg-[var(--bg-card)] group-hover:bg-[var(--bg-secondary)] transition-colors">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-[var(--accent-primary)]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" />
                        )}
                      </td>

                      {/* Lead Name (sticky) */}
                      <td className="px-3 py-3 sticky left-9 z-10 bg-[var(--bg-card)] group-hover:bg-[var(--bg-secondary)] transition-colors border-r border-[var(--border-subtle)] max-w-[210px]">
                        <div className="font-medium text-[var(--text-primary)] truncate" title={item.name}>
                          {item.name}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                            {item.telecrm_lead_id.slice(0, 12)}…
                          </span>
                          <CopyButton value={item.telecrm_lead_id} label="Copy TeleCRM Lead ID" className="h-4 w-4" />
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="px-3 py-3 max-w-[220px]">
                        <div className="text-[11px] text-[var(--text-secondary)] truncate" title={item.email || '—'}>
                          {item.email || '—'}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] truncate tabular-nums mt-0.5">
                          {item.phone || '—'}
                        </div>
                      </td>

                      {/* Campaign */}
                      <td className="px-3 py-3 max-w-[240px]">
                        <div className="text-[11px] text-[var(--text-primary)] truncate" title={item.campaign_name}>
                          {item.campaign_name}
                        </div>
                        <span className="text-[9.5px] font-mono text-[var(--text-muted)]">
                          {item.campaign_source_type}
                        </span>
                      </td>

                      {/* Assignee */}
                      <td className="px-3 py-3">
                        <div className="text-[11.5px] text-[var(--text-secondary)] truncate max-w-[140px]" title={item.assignee_identifier || 'Unassigned'}>
                          {item.assignee_name || 'Unassigned'}
                        </div>
                      </td>

                      {/* Current Status */}
                      <td className="px-3 py-3">
                        <span className={PILL_BASE_CLASSES} style={getPillStyle(item.current_status)}>
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: getStatusColor(item.current_status) }}
                          />
                          {item.current_status}
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="px-3 py-3 border-r border-[var(--border-default)]">
                        {renderDateCell(item.original_created_at_ist)}
                      </td>

                      {/* Stage Dates */}
                      <td className="px-3 py-3">
                        {renderDateCell(item.fresh_lead_at_ist, item.fresh_lead_count, item.fresh_lead_timestamp_source)}
                      </td>
                      <td className="px-3 py-3">
                        {renderDateCell(item.pres_scheduled_at_ist, item.pres_scheduled_count)}
                      </td>
                      <td className="px-3 py-3">
                        {renderDateCell(item.pres_done_at_ist, item.pres_done_count)}
                      </td>
                      <td className="px-3 py-3">
                        {renderDateCell(item.fee_pending_at_ist, item.fee_pending_count)}
                      </td>
                      <td className="px-3 py-3">
                        {renderDateCell(item.won_at_ist, item.won_count)}
                      </td>
                      <td className="px-3 py-3 border-r border-[var(--border-default)]">
                        {renderDateCell(item.lost_at_ist, item.lost_count)}
                      </td>

                      {/* Durations */}
                      <td className="px-3 py-3">{renderDurationCell(item.dur_fresh_to_pres_sched)}</td>
                      <td className="px-3 py-3">{renderDurationCell(item.dur_fresh_to_pres_done)}</td>
                      <td className="px-3 py-3">{renderDurationCell(item.dur_pres_sched_to_done)}</td>
                      <td className="px-3 py-3">{renderDurationCell(item.dur_pres_done_to_fee_pending)}</td>
                      <td className="px-3 py-3">{renderDurationCell(item.dur_pres_sched_to_fee_pending)}</td>
                      <td className="px-3 py-3">{renderDurationCell(item.dur_fee_pending_to_won)}</td>
                      <td className="px-3 py-3 border-r border-[var(--border-default)]">
                        {renderDurationCell(item.dur_created_to_won)}
                      </td>

                      {/* Data Quality */}
                      <td className="px-3 py-3">{renderCompletenessBadge(item)}</td>
                      <td className="px-3 py-3">{renderDateCell(item.last_history_synced_at_ist)}</td>
                    </tr>

                    {isExpanded && (
                      <tr>
                        <td colSpan={22} className="p-0">
                          <LeadLifecycleTimelinePanel
                            lifecycleLeadId={item.id}
                            telecrmLeadId={item.telecrm_lead_id}
                            onRefreshLead={onRefreshLead}
                            isRefreshingLead={refreshingLeadId === item.telecrm_lead_id}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-nav)]/60 flex flex-wrap items-center justify-between gap-3 text-[11.5px] font-mono">
        <span className="text-[var(--text-muted)]">
          Page <strong className="text-[var(--text-primary)]">{page}</strong> of{' '}
          <strong className="text-[var(--text-primary)]">{totalPages}</strong>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(1)}
            aria-label="First page"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(totalPages)}
            aria-label="Last page"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
