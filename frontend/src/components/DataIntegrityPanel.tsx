import React from 'react';
import { ShieldCheck, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import { DataIntegrityResponse } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';

interface DataIntegrityPanelProps {
  integrity?: DataIntegrityResponse;
}

export const DataIntegrityPanel: React.FC<DataIntegrityPanelProps> = ({ integrity }) => {
  if (!integrity) return null;

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151D]">
        <div className="flex items-center gap-2.5">
          <div
            className="p-1.5 rounded-[4px] border shrink-0"
            style={getPillStyle(integrity.is_fully_valid ? 'positive' : 'negative')}
          >
            {integrity.is_fully_valid ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
          </div>
          <div>
            <h2 className="text-[13px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase">
              Data Integrity & Mathematical Invariant Audit
            </h2>
            <p className="text-[11px] text-[#8A8F9C] mt-0.5">
              Verifies conservation rule: cumulative created leads equals sum of verified status distribution for every day.
            </p>
          </div>
        </div>

        <span
          className={PILL_BASE_CLASSES}
          style={getPillStyle(integrity.is_fully_valid ? 'positive' : 'negative')}
        >
          {integrity.is_fully_valid ? (
            <span className="flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" /> 100% Mathematically Valid
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> {integrity.days_with_issues} Days Require Review
            </span>
          )}
        </span>
      </div>

      <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[11px] uppercase tracking-[0.04em]">Days Verified</span>
          <span className="text-lg font-semibold text-[#E8EAED] font-mono tabular-nums mt-0.5 block">{integrity.total_days_checked}</span>
        </div>
        <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[11px] uppercase tracking-[0.04em]">Integrity Violations</span>
          <span className={`text-lg font-semibold font-mono tabular-nums mt-0.5 block ${integrity.days_with_issues === 0 ? 'text-[#3DD68C]' : 'text-[#F0655B]'}`}>
            {integrity.days_with_issues}
          </span>
        </div>
        <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[11px] uppercase tracking-[0.04em]">Missing History Records</span>
          <span className="text-lg font-semibold text-[#3DD68C] font-mono tabular-nums mt-0.5 block">{integrity.missing_history_count}</span>
        </div>
        <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[11px] uppercase tracking-[0.04em]">Low Confidence Timestamps</span>
          <span className="text-lg font-semibold text-[#8A8F9C] font-mono tabular-nums mt-0.5 block">{integrity.low_confidence_count}</span>
        </div>
      </div>
    </div>
  );
};
