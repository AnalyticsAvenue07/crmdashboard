import React from 'react';
import { Filter } from 'lucide-react';
import { FunnelResponse } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { hexToRgba } from '../lib/utils';
import { SectionHeader } from './ui/Primitives';

interface ExecutiveFunnelProps {
  funnel?: FunnelResponse;
  onStageClick: (stage: string) => void;
}

export const ExecutiveFunnel: React.FC<ExecutiveFunnelProps> = ({ funnel, onStageClick }) => {
  if (!funnel) return null;

  return (
    <div className="tc-card overflow-hidden flex flex-col">
      <SectionHeader
        icon={<Filter className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Executive Conversion Funnel"
        description="Linear lifecycle progression versus lateral lead dispositions."
      />

      <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1">
        {/* Core Linear Funnel */}
        <div className="xl:col-span-7 space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Core Linear Funnel
          </h3>
          <div className="space-y-2">
            {funnel.core_stages.map((stage, idx) => {
              const widthPct = Math.max(4, Math.min(100, stage.conversion_rate));
              const stageColor = getStatusColor(stage.stage) || '#34D399';
              return (
                <button
                  key={stage.stage}
                  type="button"
                  onClick={() => onStageClick(stage.stage)}
                  className="w-full text-left p-3 rounded-[10px] bg-[var(--bg-secondary)]/60 border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/65 transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px] mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-5 w-5 rounded-[5px] bg-[var(--bg-inset)] border border-[var(--border-default)] flex items-center justify-center text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-[var(--text-primary)] truncate group-hover:text-white">
                        {stage.stage}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                      <span className="font-semibold text-[var(--text-primary)] text-[13px]">
                        {stage.count.toLocaleString()}
                      </span>
                      <span
                        className="text-[10.5px] px-1.5 py-0.5 rounded-[4px] font-medium"
                        style={{
                          color: stageColor,
                          backgroundColor: hexToRgba(stageColor, 0.12),
                        }}
                      >
                        {stage.conversion_rate}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-[var(--bg-inset)] rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${widthPct}%`,
                        background: `linear-gradient(90deg, ${hexToRgba(stageColor, 0.72)}, ${stageColor})`,
                      }}
                    />
                  </div>
                  {stage.drop_off_rate > 0 && (
                    <div className="mt-1.5 text-[10.5px] font-mono text-[var(--text-muted)]">
                      Drop-off: <span className="text-[var(--warning)]">{stage.drop_off_rate}%</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lateral Dispositions */}
        <div className="xl:col-span-5 space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Lateral Dispositions
          </h3>
          <div className="space-y-2">
            {funnel.lateral_dispositions.map((disp) => {
              const color = getStatusColor(disp.stage);
              return (
                <button
                  key={disp.stage}
                  type="button"
                  onClick={() => onStageClick(disp.stage)}
                  className="w-full text-left p-3 rounded-[10px] bg-[var(--bg-secondary)]/60 border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/65 transition-all cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <div className="min-w-0">
                      <span className="text-[12.5px] font-medium text-[var(--text-primary)] block truncate group-hover:text-white">
                        {disp.stage}
                      </span>
                      <span className="text-[10.5px] text-[var(--text-muted)] font-mono tabular-nums">
                        {disp.conversion_rate}% of campaign
                      </span>
                    </div>
                  </div>
                  <span className="text-[14px] font-mono font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                    {disp.count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
