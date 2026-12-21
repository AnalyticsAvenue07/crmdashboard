import React from 'react';
import { Filter } from 'lucide-react';
import { FunnelResponse } from '../types/dashboard';
import { TOKENS } from '../tokens';

interface ExecutiveFunnelProps {
  funnel?: FunnelResponse;
  onStageClick: (stage: string) => void;
}

export const ExecutiveFunnel: React.FC<ExecutiveFunnelProps> = ({ funnel, onStageClick }) => {
  if (!funnel) return null;

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] bg-[#12151D]">
        <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
          <Filter className="h-3.5 w-3.5 text-[#5B8DEF]" />
          Executive Conversion Funnel & Dispositions
        </h2>
        <p className="text-[11px] text-[#8A8F9C] mt-0.5">
          Linear lifecycle stages versus lateral lead dispositions.
        </p>
      </div>

      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Core Linear Funnel */}
        <div className="lg:col-span-7 space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#8A8F9C]">
            Core Linear Funnel
          </h3>
          <div className="space-y-1.5">
            {funnel.core_stages.map((stage) => {
              const widthPct = Math.max(15, stage.conversion_rate);
              return (
                <div
                  key={stage.stage}
                  onClick={() => onStageClick(stage.stage)}
                  className="p-2.5 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] hover:border-[#5B8DEF]/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-[#E8EAED]">{stage.stage}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#E8EAED] text-[13px] tabular-nums">
                        {stage.count}
                      </span>
                      <span className="text-[11px] text-[#3DD68C] font-mono tabular-nums">
                        {stage.conversion_rate}% Conv.
                      </span>
                    </div>
                  </div>
                  {/* Visual Funnel Bar */}
                  <div className="w-full bg-[#0B0E14] rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-[#3DD68C] h-full rounded-full transition-all duration-500"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Lateral Dispositions */}
        <div className="lg:col-span-5 space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#8A8F9C]">
            Lateral Dispositions
          </h3>
          <div className="space-y-1.5">
            {funnel.lateral_dispositions.map((disp) => (
              <div
                key={disp.stage}
                onClick={() => onStageClick(disp.stage)}
                className="p-2.5 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] hover:border-[#5B8DEF]/40 transition-colors cursor-pointer flex items-center justify-between"
              >
                <div>
                  <span className="text-xs font-medium text-[#E8EAED] block">{disp.stage}</span>
                  <span className="text-[10px] text-[#8A8F9C] font-mono tabular-nums">{disp.conversion_rate}% of Campaign</span>
                </div>
                <span className="text-[13px] font-mono font-semibold text-[#E8EAED] tabular-nums">{disp.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
