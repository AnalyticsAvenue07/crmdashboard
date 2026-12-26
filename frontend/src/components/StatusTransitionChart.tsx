import React from 'react';
import { GitCommitHorizontal, ArrowRight } from 'lucide-react';
import { StatusTransitionResponse } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';
import { SectionHeader } from './ui/Primitives';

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
    <div className="tc-card overflow-hidden flex flex-col">
      <SectionHeader
        icon={<GitCommitHorizontal className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Status Change Activity"
        description="Discrete state transitions detected during synchronization. Click any path to inspect leads."
        actions={
          <>
            <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
              Events:{' '}
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {transitions.total_transitions}
              </span>
            </span>
            <ExportButton
              reportType="status-changes"
              campaignId={campaignId}
              startDate={startDate}
              endDate={endDate}
              label="Export"
              buttonSize="sm"
            />
          </>
        }
      />

      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto">
        {transitions.transitions.map((t) => {
          const fromColor = getStatusColor(t.from_status);
          const toColor = getStatusColor(t.to_status);
          return (
            <button
              key={t.transition}
              type="button"
              onClick={() => onTransitionClick(t.from_status, t.to_status)}
              className="w-full text-left p-3 rounded-[10px] bg-[var(--bg-secondary)]/60 border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/65 transition-all cursor-pointer group space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] min-w-0 flex-1">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: fromColor }}
                  />
                  <span className="text-[var(--text-secondary)] truncate">{t.from_status}</span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: toColor }}
                  />
                  <span className="text-[var(--text-primary)] font-medium truncate">
                    {t.to_status}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                  <span className="text-[11.5px] font-semibold text-[#8BB3FA] bg-[var(--accent-subtle)] border border-[var(--accent-border)] px-1.5 py-0.5 rounded-[5px]">
                    {t.count}
                  </span>
                  <span className="text-[10.5px] text-[var(--text-muted)] w-9 text-right">
                    {t.percentage}%
                  </span>
                </div>
              </div>
              <div className="h-[3px] w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, t.percentage)}%`,
                    background: `linear-gradient(90deg, ${fromColor}, ${toColor})`,
                    opacity: 0.72,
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
