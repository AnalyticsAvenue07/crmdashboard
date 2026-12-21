import React from 'react';
import { ShieldCheck, AlertTriangle, Users, Database } from 'lucide-react';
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
  dataAsOf,
}) => {
  if (!reconciliation) return null;

  const isReconciled = reconciliation.is_reconciled && reconciliation.difference === 0;

  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div
          className={`h-9 w-9 rounded-[6px] flex items-center justify-center ${
            isReconciled
              ? 'bg-[#3DD68C]/10 border border-[#3DD68C]/30 text-[#3DD68C]'
              : 'bg-[#F0655B]/10 border border-[#F0655B]/30 text-[#F0655B]'
          }`}
        >
          {isReconciled ? <ShieldCheck className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide">
              Assignee Lead Conservation & Reconciliation
            </h3>
            <span
              className={PILL_BASE_CLASSES}
              style={getPillStyle(isReconciled ? 'positive' : 'negative')}
            >
              {isReconciled ? '100% Invariant' : 'Discrepancy Detected'}
            </span>
          </div>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Every live TeleCRM campaign lead belongs to exactly one assignee or the explicit unassigned bucket.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 flex-wrap text-xs font-mono">
        <div className="bg-[#1A1E29] px-3 py-1.5 rounded-[4px] border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[10px] uppercase font-sans font-semibold tracking-wider">
            Total Campaign Leads
          </span>
          <span className="text-[#E8EAED] font-bold text-sm">{totalUniqueLeads}</span>
        </div>

        <div className="bg-[#1A1E29] px-3 py-1.5 rounded-[4px] border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[10px] uppercase font-sans font-semibold tracking-wider">
            Sum of Assignee Leads
          </span>
          <span className="text-[#5B8DEF] font-bold text-sm">
            {reconciliation.sum_assignee_leads}
          </span>
        </div>

        <div className="bg-[#1A1E29] px-3 py-1.5 rounded-[4px] border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[10px] uppercase font-sans font-semibold tracking-wider">
            Unassigned
          </span>
          <span className="text-[#E8EAED] font-bold text-sm">
            {reconciliation.unassigned_leads}
          </span>
        </div>

        <div className="bg-[#1A1E29] px-3 py-1.5 rounded-[4px] border border-[#242938]">
          <span className="text-[#8A8F9C] block text-[10px] uppercase font-sans font-semibold tracking-wider">
            Difference
          </span>
          <span
            className={`font-bold text-sm ${
              reconciliation.difference === 0 ? 'text-[#3DD68C]' : 'text-[#F0655B]'
            }`}
          >
            {reconciliation.difference}
          </span>
        </div>
      </div>
    </div>
  );
};
