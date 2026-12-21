import React from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { User, ChevronRight, PieChart } from 'lucide-react';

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
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {assignees.map((assignee) => {
        const isUnassigned = assignee.assignee_id === 'unassigned';
        // Get top statuses sorted by count
        const topStatuses = Object.entries(assignee.status_summary || {})
          .filter(([_, count]) => count > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5);

        return (
          <div
            key={assignee.assignee_id}
            onClick={() => onSelectAssignee(assignee.assignee_id)}
            className="bg-[#12151D] hover:bg-[#1A1E29]/80 border border-[#242938] hover:border-[#5B8DEF]/40 rounded-[6px] p-4 transition-all cursor-pointer group shadow-sm flex flex-col justify-between"
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`h-9 w-9 rounded-[6px] flex items-center justify-center font-mono font-bold text-xs shrink-0 ${
                      isUnassigned
                        ? 'bg-[#8A8F9C]/15 text-[#8A8F9C] border border-[#8A8F9C]/30'
                        : 'bg-[#5B8DEF]/15 text-[#5B8DEF] border border-[#5B8DEF]/30'
                    }`}
                  >
                    {isUnassigned ? '—' : assignee.assignee_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#E8EAED] group-hover:text-[#5B8DEF] transition truncate">
                      {assignee.assignee_name}
                    </h3>
                    <p className="text-[11px] text-[#8A8F9C] truncate font-mono">
                      {assignee.telecrm_assignee_id || (isUnassigned ? 'Unassigned leads' : 'Assignee')}
                    </p>
                  </div>
                </div>

                <ChevronRight className="h-4 w-4 text-[#8A8F9C] group-hover:text-[#5B8DEF] group-hover:translate-x-0.5 transition shrink-0 mt-1" />
              </div>

              {/* Lead Counts and Campaign Share */}
              <div className="bg-[#0B0E14] border border-[#242938] rounded-[4px] p-2.5 mb-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-[#8A8F9C] uppercase tracking-wider block font-semibold">
                    Assigned Leads
                  </span>
                  <span className="text-lg font-bold text-[#E8EAED] font-mono">
                    {assignee.total_leads}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#8A8F9C] uppercase tracking-wider block font-semibold">
                    Campaign Share
                  </span>
                  <span className="text-base font-bold text-[#5B8DEF] font-mono">
                    {assignee.percentage_of_campaign.toFixed(1)}%
                  </span>
                </div>
              </div>

              {/* Mini Status Breakdown */}
              <div className="space-y-1.5">
                <span className="text-[10px] text-[#8A8F9C] uppercase tracking-wider block font-semibold">
                  Status Distribution
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {topStatuses.map(([status, count]) => (
                    <button
                      key={status}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDrilldown({
                          assignee: assignee.assignee_id,
                          currentStatus: status,
                          title: `${assignee.assignee_name} • ${status} (${count} leads)`,
                        });
                      }}
                      className="px-2 py-0.5 rounded-[4px] text-[11px] font-mono bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] text-[#E8EAED] flex items-center gap-1.5 transition cursor-pointer"
                      title={`Click to view ${count} leads in ${status}`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: getStatusColor(status) }}
                      />
                      <span className="text-xs truncate max-w-[110px]">{status}:</span>
                      <strong className="font-semibold text-[#E8EAED]">{count}</strong>
                    </button>
                  ))}
                  {topStatuses.length === 0 && (
                    <span className="text-[11px] text-[#565B68] italic font-mono">No active statuses</span>
                  )}
                </div>
              </div>
            </div>

            {/* Footer action bar */}
            <div className="mt-4 pt-3 border-t border-[#242938] flex items-center justify-between text-[11px] text-[#8A8F9C]">
              <span className="group-hover:text-[#E8EAED] transition">View Performance Details</span>
              <span className="font-mono text-[10px] text-[#5B8DEF]">Deep Dive →</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
