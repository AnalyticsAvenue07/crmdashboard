import React from 'react';
import { ShieldCheck, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import { DataIntegrityResponse } from '../types/dashboard';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { SectionHeader } from './ui/Primitives';

interface DataIntegrityPanelProps {
  integrity?: DataIntegrityResponse;
}

export const DataIntegrityPanel: React.FC<DataIntegrityPanelProps> = ({ integrity }) => {
  if (!integrity) return null;

  const isValid = integrity.is_fully_valid;

  const metrics = [
    {
      label: 'Days Verified',
      value: integrity.total_days_checked,
      color: 'var(--text-primary)',
    },
    {
      label: 'Integrity Violations',
      value: integrity.days_with_issues,
      color: integrity.days_with_issues === 0 ? 'var(--success)' : 'var(--danger)',
    },
    {
      label: 'Missing History Records',
      value: integrity.missing_history_count,
      color: integrity.missing_history_count === 0 ? 'var(--success)' : 'var(--warning)',
    },
    {
      label: 'Low Confidence Timestamps',
      value: integrity.low_confidence_count,
      color: integrity.low_confidence_count === 0 ? 'var(--text-secondary)' : 'var(--warning)',
    },
  ];

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={
          <div
            className="h-8 w-8 rounded-[8px] border flex items-center justify-center shrink-0"
            style={getPillStyle(isValid ? 'positive' : 'negative')}
          >
            {isValid ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
          </div>
        }
        title="Data Integrity & Mathematical Invariant Audit"
        description="Verifies conservation rule: cumulative created leads equals sum of verified status distribution for every day."
        actions={
          <span
            className={PILL_BASE_CLASSES}
            style={getPillStyle(isValid ? 'positive' : 'negative')}
          >
            {isValid ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                100% Mathematically Valid
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3" />
                {integrity.days_with_issues} Days Require Review
              </>
            )}
          </span>
        }
      />

      <div className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="p-4 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]"
          >
            <span className="text-[11px] font-medium text-[var(--text-muted)] block">
              {m.label}
            </span>
            <span
              className="text-[24px] font-semibold font-mono tabular-nums mt-1.5 block tracking-[-0.02em] leading-none"
              style={{ color: m.color }}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
