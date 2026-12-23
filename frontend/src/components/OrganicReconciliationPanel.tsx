import React, { useState } from 'react';
import { 
  ShieldCheck, AlertTriangle, XCircle, RefreshCw, ChevronDown, 
  ChevronUp, Database, CheckCircle2, Clock, Leaf, AlertCircle
} from 'lucide-react';
import { OrganicReconciliation } from '../types/dashboard';
import { TOKENS, getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface OrganicReconciliationPanelProps {
  reconciliation?: OrganicReconciliation;
  onRefresh: () => void;
  isLoading?: boolean;
}

export const OrganicReconciliationPanel: React.FC<OrganicReconciliationPanelProps> = ({
  reconciliation,
  onRefresh,
  isLoading = false,
}) => {
  const [showDetails, setShowDetails] = useState(false);

  if (!reconciliation) return null;

  const isVerified = reconciliation.audit_status === 'AUDIT VERIFIED';
  const isWarning = reconciliation.audit_status === 'AUDIT WARNING';
  const isFailed = reconciliation.audit_status === 'AUDIT FAILED';

  const badgeStyle = isVerified ? 'positive' : isWarning ? 'neutral' : 'negative';

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Top Banner Bar */}
      <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-[6px] bg-[#1A1E29] border border-[#242938] flex items-center justify-center shrink-0">
            {isVerified ? (
              <ShieldCheck className="h-5 w-5 text-[#3DD68C]" />
            ) : isWarning ? (
              <AlertTriangle className="h-5 w-5 text-[#5B8DEF]" />
            ) : (
              <XCircle className="h-5 w-5 text-[#F0655B]" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[13px] font-semibold text-[#E8EAED] uppercase tracking-[0.01em] flex items-center gap-1.5">
                <Leaf className="h-3.5 w-3.5 text-[#3DD68C]" />
                TELECRM VS LOCAL ORGANIC RECONCILIATION
              </h2>
              <span className={PILL_BASE_CLASSES} style={getPillStyle(badgeStyle)}>
                {isVerified && <CheckCircle2 className="h-3 w-3 inline mr-0.5" />}
                {reconciliation.audit_status}
              </span>
            </div>
            <p className="text-[11px] text-[#8A8F9C] mt-0.5">
              {reconciliation.reconciliation_detail}
            </p>
          </div>
        </div>

        {/* Right side stats + actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-1.5 gap-3 text-xs font-mono">
            <div>
              <span className="text-[#8A8F9C] text-[10px] block">TeleCRM</span>
              <span className="font-bold text-[#E8EAED]">{reconciliation.telecrm_organic_leads}</span>
            </div>
            <span className="text-[#565B68]">vs</span>
            <div>
              <span className="text-[#8A8F9C] text-[10px] block">Local DB</span>
              <span className="font-bold text-[#3DD68C]">{reconciliation.local_organic_leads}</span>
            </div>
            <span className="text-[#565B68]">diff</span>
            <div>
              <span className="text-[#8A8F9C] text-[10px] block">Variance</span>
              <span className={`font-bold ${reconciliation.difference === 0 ? 'text-[#3DD68C]' : 'text-[#F0655B]'}`}>
                {reconciliation.difference > 0 ? `+${reconciliation.difference}` : reconciliation.difference}
              </span>
            </div>
          </div>

          <ExportButton
            reportType="reconciliation"
            label="Export ▾"
            buttonSize="sm"
          />

          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-1.5 rounded-[6px] bg-[#1A1E29] hover:bg-[#202533] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
            title="Refresh reconciliation audit"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => setShowDetails(!showDetails)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-[#1A1E29] hover:bg-[#202533] text-[#8A8F9C] hover:text-[#E8EAED] text-[11px] font-medium border border-[#242938] transition cursor-pointer"
          >
            <span>Audit Details</span>
            {showDetails ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* Dual Scope Warning (if lead exists in both target campaign and organic scope) */}
      {reconciliation.dual_scope_warning && (
        <div className="px-4 py-2 bg-[#5B8DEF]/10 border-t border-[#5B8DEF]/30 flex items-center justify-between gap-2 text-[11px] text-[#5B8DEF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{reconciliation.dual_scope_warning}</span>
          </div>
          <span className="text-[10px] font-mono text-[#8A8F9C]">
            Independent Scopes Preserved
          </span>
        </div>
      )}

      {/* Detailed Audit Table Drawer */}
      {showDetails && (
        <div className="border-t border-[#242938] p-4 bg-[#0B0E14]/70 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">TeleCRM Fetched</span>
              <span className="text-base font-bold font-mono text-[#E8EAED]">{reconciliation.records_fetched}</span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Organic Detected</span>
              <span className="text-base font-bold font-mono text-[#5B8DEF]">
                {reconciliation.organic_detected ?? reconciliation.unique_records}
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Persisted (Ins / Upd)</span>
              <span className="text-base font-bold font-mono text-[#3DD68C]">
                {(reconciliation.organic_inserted ?? 0) + (reconciliation.organic_updated ?? 0)}{' '}
                <span className="text-[10px] text-[#8A8F9C] font-normal">
                  ({reconciliation.organic_inserted ?? 0} / {reconciliation.organic_updated ?? 0})
                </span>
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Quarantined Conflicts</span>
              <span className={`text-base font-bold font-mono ${(reconciliation.organic_conflicts ?? 0) > 0 ? 'text-[#F0B429]' : 'text-[#3DD68C]'}`}>
                {reconciliation.organic_conflicts ?? 0}
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Failed / Skipped</span>
              <span className={`text-base font-bold font-mono ${(reconciliation.organic_failed ?? 0) > 0 ? 'text-[#F0655B]' : 'text-[#E8EAED]'}`}>
                {reconciliation.organic_failed ?? 0} / {reconciliation.organic_skipped ?? 0}
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Duplicates / Missing</span>
              <span className="text-base font-bold font-mono text-[#E8EAED]">
                {reconciliation.duplicate_records} / {reconciliation.missing_records}
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Sync Duration</span>
              <span className="text-base font-bold font-mono text-[#E8EAED]">
                {reconciliation.sync_duration_seconds ? `${reconciliation.sync_duration_seconds}s` : '—'}
              </span>
            </div>
            <div className="p-2.5 rounded-[6px] bg-[#12151D] border border-[#242938]">
              <span className="text-[10px] text-[#8A8F9C] uppercase font-mono block">Last Synchronized</span>
              <span className="text-xs font-mono text-[#8A8F9C] block mt-1">
                {reconciliation.last_sync_at || 'Not synced yet'}
              </span>
            </div>
          </div>

          {/* Status Breakdown Comparison Table */}
          {reconciliation.status_comparison && reconciliation.status_comparison.length > 0 && (
            <div className="border border-[#242938] rounded-[6px] overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#1A1E29] text-[10px] text-[#8A8F9C] uppercase font-mono border-b border-[#242938]">
                  <tr>
                    <th className="py-2 px-3">Verified Status</th>
                    <th className="py-2 px-3 text-right">TeleCRM Count</th>
                    <th className="py-2 px-3 text-right">Local DB</th>
                    <th className="py-2 px-3 text-right">Variance</th>
                    <th className="py-2 px-3 text-center">Audit Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#242938]/40 font-mono text-[11px]">
                  {reconciliation.status_comparison
                    .filter((item) => item.db_count > 0 || item.telecrm_count > 0)
                    .map((item) => (
                      <tr key={item.status} className="hover:bg-[#1A1E29]/40">
                        <td className="py-2 px-3 flex items-center gap-2 text-[#E8EAED]">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: getStatusColor(item.status) }}
                          />
                          <span>{item.status}</span>
                        </td>
                        <td className="py-2 px-3 text-right text-[#8A8F9C] tabular-nums">{item.telecrm_count}</td>
                        <td className="py-2 px-3 text-right text-[#E8EAED] font-semibold tabular-nums">{item.db_count}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          <span className={item.difference === 0 ? 'text-[#3DD68C]' : 'text-[#F0655B]'}>
                            {item.difference === 0 ? '0' : item.difference}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          {item.is_matched ? (
                            <span className="text-[10px] text-[#3DD68C] font-semibold flex items-center justify-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> MATCHED
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#F0655B] font-semibold flex items-center justify-center gap-1">
                              <XCircle className="h-3 w-3" /> DISCREPANCY
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
