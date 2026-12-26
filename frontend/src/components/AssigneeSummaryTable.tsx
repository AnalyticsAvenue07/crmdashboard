import React from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { getInitials } from '../lib/utils';
import { ChevronRight, BarChart2 } from 'lucide-react';
import { SectionHeader } from './ui/Primitives';

interface Props {
  assignees: AssigneeSummaryItem[];
  campaignUniqueLeads: number;
  onSelectAssignee: (assigneeId: string) => void;
  onDrilldown: (params: { assignee: string; currentStatus?: string; title?: string }) => void;
}

export const AssigneeSummaryTable: React.FC<Props> = ({
  assignees,
  onSelectAssignee,
  onDrilldown,
}) => {
  const statusSet = new Set<string>();
  assignees.forEach((a) => {
    Object.keys(a.status_summary || {}).forEach((st) => statusSet.add(st));
  });

  const preferredOrder = [
    'Fresh Leads',
    'Presentation Scheduled',
    'Presentation Done',
    'Call Not Picked',
    'Call Back Later',
    'Fee Pending',
    'Future Prospect',
    'Not Interested',
    'Won',
    'Lost',
    'Wrong Number',
  ];

  const orderedStatuses = [
    ...preferredOrder.filter((s) => statusSet.has(s)),
    ...Array.from(statusSet)
      .filter((s) => !preferredOrder.includes(s))
      .sort(),
  ];

  const columnTotals: Record<string, number> = {};
  orderedStatuses.forEach((st) => {
    columnTotals[st] = assignees.reduce((acc, a) => acc + (a.status_summary[st] || 0), 0);
  });
  const grandTotalLeads = assignees.reduce((acc, a) => acc + a.total_leads, 0);

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<BarChart2 className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Assignee Performance Breakdown"
        description="Click any assignee name to open deep-dive analytics. Click any count to drill into leads."
        actions={
          <span className="text-[11.5px] text-[var(--text-muted)] font-mono">
            <strong className="text-[var(--text-primary)]">{assignees.length}</strong> Active
            Assignees
          </span>
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full text-[12px] text-left border-separate border-spacing-0">
          <thead>
            <tr className="bg-[#121A2C] text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] font-semibold">
              <th className="py-3 px-4 sticky left-0 z-20 bg-[#121A2C] border-r border-b border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] min-w-[210px]">
                Assignee
              </th>
              <th className="py-3 px-3 text-right border-r border-b border-[var(--border-default)] min-w-[78px]">
                Leads
              </th>
              <th className="py-3 px-3 text-right border-r border-b border-[var(--border-default)] min-w-[110px]">
                % Share
              </th>
              {orderedStatuses.map((status) => (
                <th
                  key={status}
                  className="py-3 px-3 text-right border-r border-b border-[var(--border-subtle)] whitespace-nowrap min-w-[96px]"
                  title={status}
                >
                  <span className="flex items-center justify-end gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: getStatusColor(status) }}
                    />
                    <span>{status}</span>
                  </span>
                </th>
              ))}
              <th className="py-3 px-3 text-center border-b border-[var(--border-default)] min-w-[60px]">
                Open
              </th>
            </tr>
          </thead>
          <tbody>
            {assignees.map((assignee) => {
              const isUnassigned = assignee.assignee_id === 'unassigned';
              return (
                <tr key={assignee.assignee_id} className="group transition-colors hover:bg-[#161F33]/60">
                  <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#0F1523] group-hover:bg-[#161F33] transition-colors border-r border-b border-[var(--border-subtle)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.35)]">
                    <button
                      type="button"
                      onClick={() => onSelectAssignee(assignee.assignee_id)}
                      className="text-left font-medium text-[var(--text-primary)] hover:text-[#8BB3FA] transition flex items-center gap-2.5 cursor-pointer w-full"
                    >
                      <span
                        className={`h-7 w-7 rounded-[7px] flex items-center justify-center shrink-0 text-[10.5px] font-mono font-semibold border ${
                          isUnassigned
                            ? 'bg-slate-400/10 text-[var(--text-muted)] border-[var(--border-default)]'
                            : 'bg-[var(--accent-subtle)] text-[#8BB3FA] border-[var(--accent-border)]'
                        }`}
                      >
                        {isUnassigned ? '—' : getInitials(assignee.assignee_name)}
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate text-[12.5px]">{assignee.assignee_name}</span>
                        {assignee.telecrm_assignee_id &&
                          assignee.telecrm_assignee_id !== assignee.assignee_name && (
                            <span className="block text-[10px] text-[var(--text-muted)] truncate font-mono">
                              {assignee.telecrm_assignee_id}
                            </span>
                          )}
                      </div>
                    </button>
                  </td>

                  <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-b border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() =>
                        onDrilldown({
                          assignee: assignee.assignee_id,
                          title: `All Leads assigned to ${assignee.assignee_name}`,
                        })
                      }
                      className="font-semibold text-[var(--text-primary)] hover:text-[#8BB3FA] hover:underline cursor-pointer"
                      title="View all assigned leads"
                    >
                      {assignee.total_leads}
                    </button>
                  </td>

                  <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-b border-[var(--border-subtle)]">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-12 bg-white/[0.06] rounded-full h-1.5 overflow-hidden hidden sm:block">
                        <div
                          className="bg-[var(--accent-primary)] h-full rounded-full"
                          style={{
                            width: `${Math.min(100, assignee.percentage_of_campaign)}%`,
                          }}
                        />
                      </div>
                      <span className="font-medium text-[var(--text-secondary)]">
                        {assignee.percentage_of_campaign.toFixed(1)}%
                      </span>
                    </div>
                  </td>

                  {orderedStatuses.map((status) => {
                    const count = assignee.status_summary[status] || 0;
                    return (
                      <td
                        key={status}
                        className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-b border-[var(--border-subtle)]"
                      >
                        {count > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onDrilldown({
                                assignee: assignee.assignee_id,
                                currentStatus: status,
                                title: `${assignee.assignee_name} · ${status} (${count} leads)`,
                              })
                            }
                            className="font-medium text-[var(--text-primary)] hover:text-[#8BB3FA] hover:bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded-[5px] cursor-pointer transition"
                            title={`View ${count} ${status} leads for ${assignee.assignee_name}`}
                          >
                            {count}
                          </button>
                        ) : (
                          <span className="text-[var(--text-disabled)] select-none">—</span>
                        )}
                      </td>
                    );
                  })}

                  <td className="py-2.5 px-3 text-center border-b border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => onSelectAssignee(assignee.assignee_id)}
                      aria-label={`Open ${assignee.assignee_name} details`}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] rounded-[6px] transition cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="bg-[#121A2C] font-mono text-[12px] font-semibold text-[var(--text-primary)]">
              <td className="py-3 px-4 sticky left-0 z-20 bg-[#121A2C] border-r border-t border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] uppercase tracking-[0.04em] text-[10.5px] text-[var(--text-secondary)]">
                Total
              </td>
              <td className="py-3 px-3 text-right border-r border-t border-[var(--border-default)] text-[#8BB3FA] tabular-nums">
                {grandTotalLeads}
              </td>
              <td className="py-3 px-3 text-right border-r border-t border-[var(--border-default)] text-[var(--success)] tabular-nums">
                100.0%
              </td>
              {orderedStatuses.map((status) => (
                <td
                  key={status}
                  className="py-3 px-3 text-right border-r border-t border-[var(--border-default)] tabular-nums"
                >
                  {columnTotals[status] || 0}
                </td>
              ))}
              <td className="py-3 px-3 text-center border-t border-[var(--border-default)] text-[var(--text-muted)]">
                —
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
