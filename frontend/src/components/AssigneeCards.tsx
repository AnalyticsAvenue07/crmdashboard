import React from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { getInitials } from '../lib/utils';
import { ChevronRight } from 'lucide-react';

interface Props {
  assignees: AssigneeSummaryItem[];
  onSelectAssignee: (assigneeId: string) => void;
  onDrilldown: (params: { assignee: string; currentStatus?: string; title?: string }) => void;
}

export const AssigneeCards: React.FC<Props> = ({
  assignees,
  onSelectAssignee,
  onDrilldown,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {assignees.map((assignee) => {
        const isUnassigned = assignee.assignee_id === 'unassigned';
        const topStatuses = Object.entries(assignee.status_summary || {})
          .filter(([_, count]) => count > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5);

        return (
          <div
            key={assignee.assignee_id}
            onClick={() => onSelectAssignee(assignee.assignee_id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectAssignee(assignee.assignee_id);
              }
            }}
            className="tc-card hover:border-[var(--accent-border)] p-5 transition-all hover:-translate-y-[1px] cursor-pointer group flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`h-10 w-10 rounded-[10px] flex items-center justify-center font-mono font-semibold text-[12px] shrink-0 border ${
                      isUnassigned
                        ? 'bg-slate-400/10 text-[var(--text-muted)] border-[var(--border-default)]'
                        : 'bg-[var(--accent-subtle)] text-[#8BB3FA] border-[var(--accent-border)]'
                    }`}
                  >
                    {isUnassigned ? '—' : getInitials(assignee.assignee_name)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[14px] font-semibold text-[var(--text-primary)] group-hover:text-[#8BB3FA] transition truncate">
                      {assignee.assignee_name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] truncate font-mono">
                      {assignee.telecrm_assignee_id ||
                        (isUnassigned ? 'Unassigned leads' : 'Team member')}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition shrink-0 mt-1" />
              </div>

              <div className="bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[10px] p-3 space-y-2">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] block">
                      Assigned Leads
                    </span>
                    <span className="text-[22px] font-semibold text-[var(--text-primary)] font-mono tabular-nums leading-tight">
                      {assignee.total_leads}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] block">
                      Campaign Share
                    </span>
                    <span className="text-[17px] font-semibold text-[#8BB3FA] font-mono tabular-nums leading-tight">
                      {assignee.percentage_of_campaign.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, assignee.percentage_of_campaign)}%`,
                      background: 'linear-gradient(90deg, #5B8DEF, #7C83FD)',
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.05em] block font-medium">
                  Top Statuses
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {topStatuses.map(([status, count]) => (
                    <button
                      key={status}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDrilldown({
                          assignee: assignee.assignee_id,
                          currentStatus: status,
                          title: `${assignee.assignee_name} · ${status} (${count} leads)`,
                        });
                      }}
                      className="px-2 py-1 rounded-[6px] text-[11px] font-mono bg-[var(--bg-secondary)] hover:bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 transition cursor-pointer"
                      title={`Click to view ${count} leads in ${status}`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: getStatusColor(status) }}
                      />
                      <span className="font-sans truncate max-w-[115px]">{status}</span>
                      <strong className="font-semibold text-[var(--text-primary)] tabular-nums">
                        {count}
                      </strong>
                    </button>
                  ))}
                  {topStatuses.length === 0 && (
                    <span className="text-[11.5px] text-[var(--text-muted)] italic">
                      No active statuses
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11.5px] text-[var(--text-muted)]">
              <span className="group-hover:text-[var(--text-secondary)] transition">
                View performance details
              </span>
              <span className="font-mono text-[11px] text-[#8BB3FA]">Deep dive →</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
