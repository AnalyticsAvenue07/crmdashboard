import React from 'react';
import { GitCommit, ArrowRight } from 'lucide-react';
import { StatusTransitionResponse } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface StatusTransitionChartProps {
  transitions?: StatusTransitionResponse;
  onTransitionClick: (fromStatus: string, toStatus: string) => void;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
}

export const StatusTransitionChart: React.FC<StatusTransitionChartProps> = ({
  transitions,
  onTransitionClick,
  campaignId,
  startDate,
  endDate,
}) => {
  if (!transitions || !transitions.transitions.length) return null;

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex items-center justify-between gap-3 bg-[#12151D]">
        <div>
          <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
            <GitCommit className="h-3.5 w-3.5 text-[#5B8DEF]" />
            Status Change Activity (Transitions)
          </h2>
          <p className="text-[11px] text-[#8A8F9C] mt-0.5">
            Discrete state movement events detected during synchronization. Click to view leads.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
            Events: <span className="font-mono font-semibold text-[#E8EAED]">{transitions.total_transitions}</span>
          </span>
          <ExportButton
            reportType="status-changes"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            label="Export ▾"
            buttonSize="sm"
          />
        </div>
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {transitions.transitions.map((t) => (
          <div
            key={t.transition}
            onClick={() => onTransitionClick(t.from_status, t.to_status)}
            className="p-2.5 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] hover:border-[#5B8DEF]/40 transition-colors cursor-pointer flex items-center justify-between group"
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-[#8A8F9C] truncate max-w-[110px]">{t.from_status}</span>
              <ArrowRight className="h-3 w-3 text-[#565B68] group-hover:text-[#5B8DEF] transition-colors shrink-0" />
              <span className="text-[#E8EAED] font-medium truncate max-w-[110px]">{t.to_status}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 ml-2">
              <span className="text-xs font-mono font-semibold text-[#5B8DEF] bg-[#5B8DEF]/10 px-1.5 py-0.5 rounded-[3px] tabular-nums">
                {t.count}
              </span>
              <span className="text-[10px] text-[#8A8F9C] font-mono tabular-nums">
                {t.percentage}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
