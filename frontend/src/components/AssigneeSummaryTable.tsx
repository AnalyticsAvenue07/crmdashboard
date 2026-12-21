import React from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { User, ChevronRight, BarChart2 } from 'lucide-react';

interface Props {
  assignees: AssigneeSummaryItem[];
  campaignUniqueLeads: number;
  onSelectAssignee: (assigneeId: string) => void;
  onDrilldown: (params: { assignee: string; currentStatus?: string; title?: string }) => void;
}

export const AssigneeSummaryTable: React.FC<Props> = ({
  assignees,
  campaignUniqueLeads,
  onSelectAssignee,
  onDrilldown,
}) => {
  // Extract all distinct statuses across all assignees
  const statusSet = new Set<string>();
  assignees.forEach((a) => {
    Object.keys(a.status_summary || {}).forEach((st) => statusSet.add(st));
  });

  // Preferred canonical order, followed by other dynamic statuses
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

  // Column totals across all assignees
  const columnTotals: Record<string, number> = {};
  orderedStatuses.forEach((st) => {
    columnTotals[st] = assignees.reduce((acc, a) => acc + (a.status_summary[st] || 0), 0);
  });
  const grandTotalLeads = assignees.reduce((acc, a) => acc + a.total_leads, 0);

  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] overflow-hidden">
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide flex items-center gap-2">
            <BarChart2 className="h-4 w-4 text-[#5B8DEF]" />
            Assignee Performance Breakdown
          </h2>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Click any assignee name to open deep-dive analytics. Click any count to view lead-level drilldown.
          </p>
        </div>
        <span className="text-xs text-[#8A8F9C] font-mono">
          {assignees.length} Assignees Active
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#1A1E29] border-b border-[#242938] text-[11px] uppercase tracking-wider text-[#8A8F9C] font-medium font-mono">
              <th className="py-2.5 px-4 sticky left-0 z-20 bg-[#1A1E29] border-r border-[#242938] min-w-[200px]">
                Assignee
              </th>
              <th className="py-2.5 px-3 text-right font-mono border-r border-[#242938] min-w-[80px]">
                Leads
              </th>
              <th className="py-2.5 px-3 text-right font-mono border-r border-[#242938] min-w-[100px]">
                % Share
              </th>
              {orderedStatuses.map((status) => (
                <th
                  key={status}
                  className="py-2.5 px-3 text-right border-r border-[#242938] whitespace-nowrap min-w-[90px]"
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
              <th className="py-2.5 px-3 text-center min-w-[60px]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#242938]">
            {assignees.map((assignee) => {
              const isUnassigned = assignee.assignee_id === 'unassigned';
              return (
                <tr
                  key={assignee.assignee_id}
                  className="hover:bg-[#1A1E29]/60 transition-colors group"
                >
                  {/* Sticky Assignee Name */}
                  <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#12151D] group-hover:bg-[#1A1E29] transition-colors border-r border-[#242938]">
                    <button
                      onClick={() => onSelectAssignee(assignee.assignee_id)}
                      className="text-left font-medium text-[#E8EAED] hover:text-[#5B8DEF] transition flex items-center gap-2 cursor-pointer w-full"
                    >
                      <span
                        className={`h-6 w-6 rounded-[4px] flex items-center justify-center shrink-0 text-[10px] font-mono ${
                          isUnassigned
                            ? 'bg-[#8A8F9C]/20 text-[#8A8F9C]'
                            : 'bg-[#5B8DEF]/15 text-[#5B8DEF] border border-[#5B8DEF]/30'
                        }`}
                      >
                        {isUnassigned ? '—' : assignee.assignee_name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="truncate">
                        <span className="block truncate text-xs">{assignee.assignee_name}</span>
                        {assignee.telecrm_assignee_id && assignee.telecrm_assignee_id !== assignee.assignee_name && (
                          <span className="block text-[10px] text-[#8A8F9C] truncate font-mono">
                            {assignee.telecrm_assignee_id}
                          </span>
                        )}
                      </div>
                    </button>
                  </td>

                  {/* Total Leads (Clickable) */}
                  <td className="py-2.5 px-3 text-right font-mono border-r border-[#242938]">
                    <button
                      onClick={() =>
                        onDrilldown({
                          assignee: assignee.assignee_id,
                          title: `All Leads assigned to ${assignee.assignee_name}`,
                        })
                      }
                      className="font-bold text-[#E8EAED] hover:text-[#5B8DEF] hover:underline cursor-pointer"
                      title="View all assigned leads"
                    >
                      {assignee.total_leads}
                    </button>
                  </td>

                  {/* Campaign Share % */}
                  <td className="py-2.5 px-3 text-right font-mono border-r border-[#242938]">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-12 bg-[#1A1E29] rounded-full h-1.5 overflow-hidden hidden sm:block">
                        <div
                          className="bg-[#5B8DEF] h-1.5 rounded-full"
                          style={{
                            width: `${Math.min(100, assignee.percentage_of_campaign)}%`,
                          }}
                        />
                      </div>
                      <span className="font-semibold text-xs text-[#E8EAED]">
                        {assignee.percentage_of_campaign.toFixed(1)}%
                      </span>
                    </div>
                  </td>

                  {/* Dynamic Status Columns */}
                  {orderedStatuses.map((status) => {
                    const count = assignee.status_summary[status] || 0;
                    return (
                      <td
                        key={status}
                        className="py-2.5 px-3 text-right font-mono border-r border-[#242938]"
                      >
                        {count > 0 ? (
                          <button
                            onClick={() =>
                              onDrilldown({
                                assignee: assignee.assignee_id,
                                currentStatus: status,
                                title: `${assignee.assignee_name} • ${status} (${count} leads)`,
                              })
                            }
                            className="font-medium text-[#E8EAED] hover:text-[#5B8DEF] hover:bg-[#5B8DEF]/10 px-1.5 py-0.5 rounded cursor-pointer transition"
                            title={`View ${count} ${status} leads for ${assignee.assignee_name}`}
                          >
                            {count}
                          </button>
                        ) : (
                          <span className="text-[#565B68] select-none">—</span>
                        )}
                      </td>
                    );
                  })}

                  {/* Action */}
                  <td className="py-2.5 px-3 text-center">
                    <button
                      onClick={() => onSelectAssignee(assignee.assignee_id)}
                      className="p-1 text-[#8A8F9C] hover:text-[#5B8DEF] hover:bg-[#1A1E29] rounded transition cursor-pointer"
                      title="Open Detail View"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Footer Total Row */}
          <tfoot>
            <tr className="bg-[#1A1E29] font-mono text-xs font-bold border-t-2 border-[#242938] text-[#E8EAED]">
              <td className="py-3 px-4 sticky left-0 z-20 bg-[#1A1E29] border-r border-[#242938]">
                TOTAL
              </td>
              <td className="py-3 px-3 text-right border-r border-[#242938] text-[#5B8DEF]">
                {grandTotalLeads}
              </td>
              <td className="py-3 px-3 text-right border-r border-[#242938]">
                100.0%
              </td>
              {orderedStatuses.map((status) => (
                <td key={status} className="py-3 px-3 text-right border-r border-[#242938]">
                  {columnTotals[status] || 0}
                </td>
              ))}
              <td className="py-3 px-3 text-center">—</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
