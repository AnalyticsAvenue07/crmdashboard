import React, { useState } from 'react';
import { 
  ShieldCheck, AlertTriangle, CheckCircle2, Database, 
  ChevronDown, ChevronUp, RefreshCw, Layers
} from 'lucide-react';
import { ReconciliationSummary } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface ReconciliationPanelProps {
  reconciliation?: ReconciliationSummary;
  onRefresh?: () => void;
  isLoading?: boolean;
  campaignId?: string;
}

export const ReconciliationPanel: React.FC<ReconciliationPanelProps> = ({
  reconciliation,
  onRefresh,
  isLoading,
  campaignId,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!reconciliation) return null;

  const auditStatus = reconciliation.audit_status || (reconciliation.is_reconciled ? 'AUDIT VERIFIED' : 'AUDIT WARNING');
  const isVerified = auditStatus === 'AUDIT VERIFIED';
  const isFailed = auditStatus === 'AUDIT FAILED';
  const discrepancy = Math.abs(reconciliation.discrepancy);
  const hasTelecrmCount = reconciliation.telecrm_reported_total > 0;

  const semanticStatus = isVerified ? 'positive' : isFailed ? 'negative' : 'negative';

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Summary Bar — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-[#12151D]">
        <div className="flex items-center gap-3">
          <div
            className="p-1.5 rounded-[4px] border shrink-0"
            style={getPillStyle(semanticStatus)}
          >
            {isVerified ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-[13px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase">
                TeleCRM vs Local DB Reconciliation
              </h4>
              <span className={PILL_BASE_CLASSES} style={getPillStyle(semanticStatus)}>
                {auditStatus}
              </span>
            </div>
            <p className="text-[11px] text-[#8A8F9C] mt-0.5">
              {reconciliation.reconciliation_detail}
            </p>
          </div>
        </div>

        {/* Metrics Pill Group */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <div className="flex items-center gap-1.5 bg-[#1A1E29] px-2.5 py-1 rounded-[4px] border border-[#242938]">
            <span className="text-[#8A8F9C]">DB Live:</span>
            <span className="font-semibold text-[#E8EAED] tabular-nums">{reconciliation.live_leads_count ?? reconciliation.db_total_unique_leads}</span>
            {reconciliation.demo_records_excluded !== undefined && reconciliation.demo_records_excluded > 0 && (
              <>
                <span className="text-[#565B68]">|</span>
                <span className="text-[#F0655B]" title="Demo records isolated">
                  {reconciliation.demo_records_excluded} Demo Excluded
                </span>
              </>
            )}
          </div>

          {hasTelecrmCount && (
            <div className="flex items-center gap-1.5 bg-[#1A1E29] px-2.5 py-1 rounded-[4px] border border-[#242938]">
              <span className="text-[#8A8F9C]">TeleCRM Total:</span>
              <span className="font-semibold text-[#5B8DEF] tabular-nums">{reconciliation.telecrm_reported_total}</span>
            </div>
          )}

          {discrepancy > 0 && (
            <div className="flex items-center gap-1.5 bg-[#F0655B]/10 px-2.5 py-1 rounded-[4px] border border-[#F0655B]/30 text-[#F0655B]">
              <span>Variance:</span>
              <span className="font-bold tabular-nums">{reconciliation.discrepancy > 0 ? `+${reconciliation.discrepancy}` : reconciliation.discrepancy}</span>
            </div>
          )}

          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="p-1 rounded-[4px] bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
              title="Refresh reconciliation audit"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}

          <ExportButton
            reportType="reconciliation"
            campaignId={campaignId}
            label="Export ▾"
            buttonSize="sm"
          />

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1 text-[11px] text-[#8A8F9C] hover:text-[#E8EAED] px-2 py-1 rounded-[4px] bg-[#1A1E29] border border-[#242938] cursor-pointer"
          >
            <span>{isExpanded ? 'Hide' : 'Details'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Breakdown */}
      {isExpanded && (
        <div className="border-t border-[#242938] bg-[#0B0E14] p-4 space-y-4 text-xs font-mono">
          {/* Per-Status Comparison Table */}
          {reconciliation.status_reconciliation && reconciliation.status_reconciliation.length > 0 && (
            <div className="p-3 rounded-[6px] bg-[#12151D] border border-[#242938] overflow-x-auto">
              <h5 className="font-sans font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em] mb-2 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#3DD68C]" />
                Status-by-Status Reconciliation (TeleCRM API vs Local DB)
              </h5>
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-[#242938] text-[#8A8F9C] font-sans text-[11px] uppercase">
                    <th className="py-1.5 px-2">Status</th>
                    <th className="py-1.5 px-2 text-right">TeleCRM Count</th>
                    <th className="py-1.5 px-2 text-right">DB Live Count</th>
                    <th className="py-1.5 px-2 text-right">Variance</th>
                    <th className="py-1.5 px-2 text-center">Audit Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#242938]/40">
                  {reconciliation.status_reconciliation.map((item) => (
                    <tr key={item.status} className="hover:bg-[#1A1E29]/40">
                      <td className="py-1.5 px-2 text-[#E8EAED] font-sans font-medium">{item.status}</td>
                      <td className="py-1.5 px-2 text-right text-[#5B8DEF] tabular-nums font-mono">{item.telecrm_count}</td>
                      <td className="py-1.5 px-2 text-right text-[#3DD68C] tabular-nums font-mono">{item.db_count}</td>
                      <td className={`py-1.5 px-2 text-right font-mono tabular-nums font-semibold ${
                        item.difference === 0 ? 'text-[#8A8F9C]' : 'text-[#F0655B]'
                      }`}>
                        {item.difference > 0 ? `+${item.difference}` : item.difference}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <span className={PILL_BASE_CLASSES} style={getPillStyle(item.is_matched ? 'positive' : 'negative')}>
                          {item.is_matched ? 'MATCHED' : 'DISCREPANCY'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Canonical Status Breakdown */}
            <div className="p-3 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <h5 className="font-sans font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em] mb-2 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#5B8DEF]" />
                Canonical Current Status Counts in DB
              </h5>
              <div className="space-y-1">
                {Object.entries(reconciliation.status_distribution).map(([st, cnt]) => (
                  <div key={st} className="flex justify-between py-0.5 border-b border-[#242938]/40">
                    <span className="text-[#8A8F9C]">{st}</span>
                    <span className="font-semibold text-[#E8EAED] tabular-nums">{cnt}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Raw TeleCRM Status Breakdown */}
            <div className="p-3 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <h5 className="font-sans font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em] mb-2 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#5B8DEF]" />
                Raw Statuses Ingested from TeleCRM API
              </h5>
              <div className="space-y-1">
                {Object.entries(reconciliation.raw_status_distribution).map(([rawSt, cnt]) => (
                  <div key={rawSt} className="flex justify-between py-0.5 border-b border-[#242938]/40">
                    <span className="text-[#8A8F9C]">{rawSt}</span>
                    <span className="font-semibold text-[#E8EAED] tabular-nums">{cnt}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
