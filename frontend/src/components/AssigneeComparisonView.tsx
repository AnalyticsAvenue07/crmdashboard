import React, { useState } from 'react';
import { AssigneeSummaryItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { ArrowUpDown, BarChart3 } from 'lucide-react';

interface Props {
  assignees: AssigneeSummaryItem[];
  campaignUniqueLeads: number;
  onSelectAssignee: (assigneeId: string) => void;
}

type SortField = 'total_leads' | 'percentage' | 'presentation_done' | 'fee_pending';

export const AssigneeComparisonView: React.FC<Props> = ({
  assignees,
  campaignUniqueLeads,
  onSelectAssignee,
}) => {
  const [sortField, setSortField] = useState<SortField>('total_leads');

  const sortedAssignees = [...assignees].sort((a, b) => {
    if (sortField === 'total_leads') return b.total_leads - a.total_leads;
    if (sortField === 'percentage') return b.percentage_of_campaign - a.percentage_of_campaign;
    if (sortField === 'presentation_done') {
      return (b.status_summary['Presentation Done'] || 0) - (a.status_summary['Presentation Done'] || 0);
    }
    if (sortField === 'fee_pending') {
      return (b.status_summary['Fee Pending'] || 0) - (a.status_summary['Fee Pending'] || 0);
    }
    return 0;
  });

  const maxLeads = Math.max(...assignees.map((a) => a.total_leads), 1);

  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#242938]">
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#5B8DEF]" />
            Assignee Comparative Performance
          </h3>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Compare campaign lead allocation, share, and presentation throughput across team assignees.
          </p>
        </div>

        {/* Sort Controls */}
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="text-[#8A8F9C] flex items-center gap-1">
            <ArrowUpDown className="h-3 w-3" /> Sort by:
          </span>
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="bg-[#1A1E29] border border-[#242938] text-[#E8EAED] rounded px-2.5 py-1 text-xs outline-none focus:border-[#5B8DEF]"
          >
            <option value="total_leads">Total Leads</option>
            <option value="percentage">Campaign Share %</option>
            <option value="presentation_done">Presentation Done</option>
            <option value="fee_pending">Fee Pending</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        {sortedAssignees.map((assignee) => {
          const presDone = assignee.status_summary['Presentation Done'] || 0;
          const feePending = assignee.status_summary['Fee Pending'] || 0;
          const barWidth = (assignee.total_leads / maxLeads) * 100;

          return (
            <div
              key={assignee.assignee_id}
              onClick={() => onSelectAssignee(assignee.assignee_id)}
              className="p-3 rounded-[4px] bg-[#1A1E29]/60 hover:bg-[#1A1E29] border border-[#242938] hover:border-[#5B8DEF]/40 transition cursor-pointer group space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-[#E8EAED] group-hover:text-[#5B8DEF] transition truncate">
                    {assignee.assignee_name}
                  </span>
                  {assignee.assignee_id === 'unassigned' && (
                    <span className="text-[10px] text-[#8A8F9C] font-mono px-1.5 py-0.2 rounded bg-[#242938]">
                      UNASSIGNED
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 font-mono text-xs shrink-0">
                  <span className="text-[#8A8F9C]">
                    Done: <strong className="text-[#3DD68C]">{presDone}</strong>
                  </span>
                  <span className="text-[#8A8F9C]">
                    Fee: <strong className="text-[#5B8DEF]">{feePending}</strong>
                  </span>
                  <span className="text-[#E8EAED] font-bold">
                    {assignee.total_leads} Leads
                  </span>
                  <span className="text-[#5B8DEF] font-bold w-12 text-right">
                    {assignee.percentage_of_campaign.toFixed(1)}%
                  </span>
                </div>
              </div>

              {/* Comparative Progress Bar */}
              <div className="w-full bg-[#0B0E14] rounded-full h-2 overflow-hidden flex">
                <div
                  className="bg-[#5B8DEF] h-2 rounded-full transition-all duration-500"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
