import React from 'react';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { AssigneeReconciliation } from '../types/dashboard';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';

interface Props {
  reconciliation?: AssigneeReconciliation;
  totalUniqueLeads: number;
  dataAsOf: string;
}

export const AssigneeReconciliationBanner: React.FC<Props> = ({
  reconciliation,
  totalUniqueLeads,
}) => {
  if (!reconciliation) return null;

  const isReconciled = reconciliation.is_reconciled && reconciliation.difference === 0;

  return (
    <div className="tc-card relative overflow-hidden p-5 pl-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px]"
        style={{ backgroundColor: isReconciled ? 'var(--success)' : 'var(--danger)', opacity: 0.8 }}
        aria-hidden="true"
      />
      <div className="flex items-start sm:items-center gap-3.5">
        <div
          className="h-9 w-9 rounded-[9px] border flex items-center justify-center shrink-0"
          style={getPillStyle(isReconciled ? 'positive' : 'negative')}
        >
          {isReconciled ? (
            <ShieldCheck className="h-4 w-4" />
          ) : (
            <AlertTriangle className="h-4 w-4" />
          )}
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
              Assignee Lead Conservation &amp; Reconciliation
            </h3>
            <span
              className={PILL_BASE_CLASSES}
              style={getPillStyle(isReconciled ? 'positive' : 'negative')}
            >
              {isReconciled ? '100% Invariant' : 'Discrepancy Detected'}
            </span>
          </div>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            Every live TeleCRM campaign lead belongs to exactly one assignee or the explicit
            unassigned bucket.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full lg:w-auto font-mono">
        {[
          { label: 'Campaign Leads', value: totalUniqueLeads, color: 'var(--text-primary)' },
          {
            label: 'Sum of Assignees',
            value: reconciliation.sum_assignee_leads,
            color: 'var(--accent-primary)',
          },
          {
            label: 'Unassigned',
            value: reconciliation.unassigned_leads,
            color: 'var(--text-secondary)',
          },
          {
            label: 'Difference',
            value: reconciliation.difference,
            color: reconciliation.difference === 0 ? 'var(--success)' : 'var(--danger)',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-[var(--bg-inset)] px-3.5 py-2 rounded-[8px] border border-[var(--border-default)]"
          >
            <span className="text-[10.5px] text-[var(--text-muted)] font-sans block whitespace-nowrap">
              {item.label}
            </span>
            <span
              className="text-[16px] font-semibold tabular-nums mt-0.5 block leading-tight"
              style={{ color: item.color }}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
