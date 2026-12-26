import React, { useState } from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { ArrowUpDown, BarChart3 } from 'lucide-react';
import { getInitials } from '../lib/utils';
import { SectionHeader } from './ui/Primitives';

interface Props {
  assignees: AssigneeSummaryItem[];
  campaignUniqueLeads: number;
  onSelectAssignee: (assigneeId: string) => void;
}

type SortField = 'total_leads' | 'percentage' | 'presentation_done' | 'fee_pending';

export const AssigneeComparisonView: React.FC<Props> = ({
  assignees,
  onSelectAssignee,
}) => {
  const [sortField, setSortField] = useState<SortField>('total_leads');

  const sortedAssignees = [...assignees].sort((a, b) => {
    if (sortField === 'total_leads') return b.total_leads - a.total_leads;
    if (sortField === 'percentage') return b.percentage_of_campaign - a.percentage_of_campaign;
    if (sortField === 'presentation_done') {
      return (
        (b.status_summary['Presentation Done'] || 0) -
        (a.status_summary['Presentation Done'] || 0)
      );
    }
    if (sortField === 'fee_pending') {
      return (b.status_summary['Fee Pending'] || 0) - (a.status_summary['Fee Pending'] || 0);
    }
    return 0;
  });

  const maxLeads = Math.max(...assignees.map((a) => a.total_leads), 1);

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<BarChart3 className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Assignee Comparative Performance"
        description="Compare campaign lead allocation, share, and presentation throughput across team members."
        actions={
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-[var(--text-muted)] flex items-center gap-1">
              <ArrowUpDown className="h-3.5 w-3.5" /> Sort by
            </span>
            <select
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              aria-label="Sort assignees by metric"
              className="tc-input px-2.5 py-1.5 text-[12px] cursor-pointer"
            >
              <option value="total_leads">Total Leads</option>
              <option value="percentage">Campaign Share %</option>
              <option value="presentation_done">Presentation Done</option>
              <option value="fee_pending">Fee Pending</option>
            </select>
          </div>
        }
      />

      <div className="p-5 space-y-2.5">
        {sortedAssignees.map((assignee, rank) => {
          const presDone = assignee.status_summary['Presentation Done'] || 0;
          const feePending = assignee.status_summary['Fee Pending'] || 0;
          const barWidth = (assignee.total_leads / maxLeads) * 100;

          return (
            <button
              key={assignee.assignee_id}
              type="button"
              onClick={() => onSelectAssignee(assignee.assignee_id)}
              className="w-full text-left p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 hover:bg-[var(--bg-elevated)]/70 border border-[var(--border-default)] hover:border-[var(--accent-border)] transition-all cursor-pointer group space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[11px] font-mono text-[var(--text-muted)] w-5 shrink-0 tabular-nums">
                    #{rank + 1}
                  </span>
                  <div className="h-7 w-7 rounded-[7px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[10px] font-mono font-semibold text-[#8BB3FA] shrink-0">
                    {assignee.assignee_id === 'unassigned'
                      ? '—'
                      : getInitials(assignee.assignee_name)}
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[#8BB3FA] transition truncate">
                    {assignee.assignee_name}
                  </span>
                  {assignee.assignee_id === 'unassigned' && (
                    <span className="text-[9.5px] text-[var(--text-muted)] font-mono px-1.5 py-0.5 rounded-[4px] bg-white/[0.06]">
                      UNASSIGNED
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:gap-5 font-mono text-[12px] shrink-0 tabular-nums pl-7 sm:pl-0">
                  <span className="text-[var(--text-muted)]">
                    Done: <strong className="text-[var(--success)]">{presDone}</strong>
                  </span>
                  <span className="text-[var(--text-muted)]">
                    Fee: <strong className="text-[var(--warning)]">{feePending}</strong>
                  </span>
                  <span className="text-[var(--text-primary)] font-semibold">
                    {assignee.total_leads} leads
                  </span>
                  <span className="text-[#8BB3FA] font-semibold w-12 text-right">
                    {assignee.percentage_of_campaign.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="w-full bg-[var(--bg-inset)] rounded-full h-2 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${barWidth}%`,
                    background: 'linear-gradient(90deg, #5B8DEF 0%, #7C83FD 100%)',
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
