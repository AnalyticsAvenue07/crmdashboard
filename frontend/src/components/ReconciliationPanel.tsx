import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Database,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Layers,
} from 'lucide-react';
import { ReconciliationSummary } from '../types/dashboard';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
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

  const auditStatus =
    reconciliation.audit_status ||
    (reconciliation.is_reconciled ? 'AUDIT VERIFIED' : 'AUDIT WARNING');
  const isVerified = auditStatus === 'AUDIT VERIFIED';
  const isFailed = auditStatus === 'AUDIT FAILED';
  const discrepancy = Math.abs(reconciliation.discrepancy);
  const hasTelecrmCount = reconciliation.telecrm_reported_total > 0;

  const semanticStatus = isVerified ? 'positive' : isFailed ? 'negative' : 'warning';
  const accentColor = isVerified
    ? 'var(--success)'
    : isFailed
    ? 'var(--danger)'
    : 'var(--warning)';

  return (
    <div className="tc-card relative overflow-hidden">
      {/* Subtle left audit status stripe */}
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px]"
        style={{ backgroundColor: accentColor, opacity: 0.8 }}
        aria-hidden="true"
      />

      {/* Summary Bar */}
      <div className="px-5 py-4 pl-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className="h-9 w-9 rounded-[9px] border flex items-center justify-center shrink-0"
            style={getPillStyle(semanticStatus)}
          >
            {isVerified ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
                TeleCRM vs Local DB Reconciliation
              </h3>
              <span className={PILL_BASE_CLASSES} style={getPillStyle(semanticStatus)}>
                {auditStatus}
              </span>
            </div>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug">
              {reconciliation.reconciliation_detail}
            </p>
          </div>
        </div>

        {/* Metrics & Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-3 px-3 py-1.5 rounded-[8px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-[12px] font-mono">
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)] text-[11px] font-sans">DB Live</span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {reconciliation.live_leads_count ?? reconciliation.db_total_unique_leads}
              </span>
            </div>

            {hasTelecrmCount && (
              <>
                <span className="h-3.5 w-px bg-[var(--border-default)]" aria-hidden="true" />
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--text-muted)] text-[11px] font-sans">TeleCRM</span>
                  <span className="font-semibold text-[var(--accent-primary)] tabular-nums">
                    {reconciliation.telecrm_reported_total}
                  </span>
                </div>
              </>
            )}

            {reconciliation.demo_records_excluded !== undefined &&
              reconciliation.demo_records_excluded > 0 && (
                <>
                  <span className="h-3.5 w-px bg-[var(--border-default)]" aria-hidden="true" />
                  <span className="text-[11px] text-[var(--warning)] font-sans">
                    {reconciliation.demo_records_excluded} Demo Excluded
                  </span>
                </>
              )}
          </div>

          {discrepancy > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger)] text-[11.5px] font-mono">
              <span className="font-sans">Variance:</span>
              <span className="font-semibold tabular-nums">
                {reconciliation.discrepancy > 0
                  ? `+${reconciliation.discrepancy}`
                  : reconciliation.discrepancy}
              </span>
            </div>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="tc-btn-secondary p-1.5 cursor-pointer"
              title="Refresh reconciliation audit"
              aria-label="Refresh reconciliation audit"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}

          <ExportButton
            reportType="reconciliation"
            campaignId={campaignId}
            label="Export"
            buttonSize="sm"
          />

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            className="tc-btn-secondary flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer"
          >
            <span>{isExpanded ? 'Hide' : 'Details'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Audit Breakdown */}
      {isExpanded && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] p-5 space-y-4 text-[12px] tc-fade-in">
          {reconciliation.status_reconciliation &&
            reconciliation.status_reconciliation.length > 0 && (
              <div className="rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-default)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
                  <h4 className="font-semibold text-[var(--text-primary)] text-[12.5px]">
                    Status-by-Status Reconciliation (TeleCRM API vs Local DB)
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 text-[var(--text-muted)] text-[11px] uppercase tracking-[0.04em]">
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-4 text-right font-medium">TeleCRM Count</th>
                        <th className="py-2.5 px-4 text-right font-medium">DB Live Count</th>
                        <th className="py-2.5 px-4 text-right font-medium">Variance</th>
                        <th className="py-2.5 px-4 text-center font-medium">Audit Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {reconciliation.status_reconciliation.map((item) => (
                        <tr
                          key={item.status}
                          className="hover:bg-[var(--bg-secondary)]/50 transition-colors"
                        >
                          <td className="py-2.5 px-4 text-[var(--text-primary)] font-medium">
                            {item.status}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[var(--accent-primary)] tabular-nums font-mono">
                            {item.telecrm_count}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[var(--success)] tabular-nums font-mono">
                            {item.db_count}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                              item.difference === 0
                                ? 'text-[var(--text-muted)]'
                                : 'text-[var(--danger)]'
                            }`}
                          >
                            {item.difference > 0 ? `+${item.difference}` : item.difference}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <span
                              className={PILL_BASE_CLASSES}
                              style={getPillStyle(item.is_matched ? 'positive' : 'negative')}
                            >
                              {item.is_matched ? 'MATCHED' : 'DISCREPANCY'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-4 rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-default)]">
              <h5 className="font-semibold text-[var(--text-primary)] text-[12px] mb-3 flex items-center gap-2">
                <Database className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Canonical Current Status Counts in DB
              </h5>
              <div className="divide-y divide-[var(--border-subtle)] font-mono text-[11.5px]">
                {Object.entries(reconciliation.status_distribution).map(([st, cnt]) => (
                  <div key={st} className="flex justify-between py-1.5">
                    <span className="text-[var(--text-secondary)] font-sans">{st}</span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {cnt}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-default)]">
              <h5 className="font-semibold text-[var(--text-primary)] text-[12px] mb-3 flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[var(--accent-indigo)]" />
                Raw Statuses Ingested from TeleCRM API
              </h5>
              <div className="divide-y divide-[var(--border-subtle)] font-mono text-[11.5px]">
                {Object.entries(reconciliation.raw_status_distribution).map(([rawSt, cnt]) => (
                  <div key={rawSt} className="flex justify-between py-1.5 gap-3">
                    <span className="text-[var(--text-secondary)] truncate">{rawSt}</span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                      {cnt}
                    </span>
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
