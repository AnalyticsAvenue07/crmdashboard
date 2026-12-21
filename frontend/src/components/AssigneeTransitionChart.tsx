import React from 'react';
import { AssigneeTransitionItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { ArrowRight, Activity } from 'lucide-react';

interface Props {
  transitions: AssigneeTransitionItem[];
  onTransitionClick: (fromStatus: string, toStatus: string) => void;
}

export const AssigneeTransitionChart: React.FC<Props> = ({
  transitions,
  onTransitionClick,
}) => {
  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#5B8DEF]" />
            Status Transition History
          </h3>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Verified state-change transitions recorded across this assignee's assigned leads.
          </p>
        </div>
        <span className="text-xs font-mono text-[#8A8F9C]">
          {transitions.length} Transition Paths
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
        {transitions.map((item, idx) => (
          <button
            key={`${item.from_status}-${item.to_status}-${idx}`}
            onClick={() => onTransitionClick(item.from_status, item.to_status)}
            className="flex items-center justify-between p-3 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] hover:border-[#5B8DEF]/40 transition text-left cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: getStatusColor(item.from_status) }}
              />
              <span className="text-[#8A8F9C] truncate max-w-[90px]">{item.from_status}</span>
              <ArrowRight className="h-3 w-3 text-[#565B68] group-hover:text-[#5B8DEF] shrink-0" />
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: getStatusColor(item.to_status) }}
              />
              <span className="text-[#E8EAED] font-medium truncate max-w-[90px]">{item.to_status}</span>
            </div>
            <span className="font-mono text-xs font-bold text-[#5B8DEF] shrink-0 ml-2">
              {item.count}
            </span>
          </button>
        ))}

        {transitions.length === 0 && (
          <div className="col-span-full text-center py-6 text-xs text-[#8A8F9C] font-mono">
            No verified status transitions recorded for this assignee.
          </div>
        )}
      </div>
    </div>
  );
};
