import React from 'react';
import { AssigneeTransitionItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { ArrowRight, Activity } from 'lucide-react';
import { SectionHeader } from './ui/Primitives';

interface Props {
  transitions: AssigneeTransitionItem[];
  onTransitionClick: (fromStatus: string, toStatus: string) => void;
}

export const AssigneeTransitionChart: React.FC<Props> = ({
  transitions,
  onTransitionClick,
}) => {
  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<Activity className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Status Transition History"
        description="Verified state-change transitions recorded across this assignee's assigned leads."
        actions={
          <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
            {transitions.length} transition paths
          </span>
        }
      />

      <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto">
        {transitions.map((item, idx) => (
          <button
            key={`${item.from_status}-${item.to_status}-${idx}`}
            type="button"
            onClick={() => onTransitionClick(item.from_status, item.to_status)}
            className="flex items-center justify-between gap-2 p-3 rounded-[9px] bg-[var(--bg-secondary)]/60 hover:bg-[var(--bg-elevated)]/70 border border-[var(--border-default)] hover:border-[var(--accent-border)] transition text-left cursor-pointer group"
          >
            <div className="flex items-center gap-1.5 text-[11.5px] min-w-0">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: getStatusColor(item.from_status) }}
              />
              <span className="text-[var(--text-secondary)] truncate">{item.from_status}</span>
              <ArrowRight className="h-3 w-3 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] shrink-0" />
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: getStatusColor(item.to_status) }}
              />
              <span className="text-[var(--text-primary)] font-medium truncate">
                {item.to_status}
              </span>
            </div>
            <span className="font-mono text-[11.5px] font-semibold text-[#8BB3FA] bg-[var(--accent-subtle)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded-[5px] shrink-0 tabular-nums">
              {item.count}
            </span>
          </button>
        ))}

        {transitions.length === 0 && (
          <div className="col-span-full text-center py-8 text-[12px] text-[var(--text-muted)]">
            No verified status transitions recorded for this assignee.
          </div>
        )}
      </div>
    </div>
  );
};
