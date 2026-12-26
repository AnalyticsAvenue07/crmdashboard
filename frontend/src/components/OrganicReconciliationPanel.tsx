import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Leaf,
  AlertCircle,
} from 'lucide-react';
import { OrganicReconciliation } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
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

  const badgeStyle = isVerified ? 'positive' : isWarning ? 'warning' : 'negative';
  const accentColor = isVerified
    ? 'var(--success)'
    : isWarning
    ? 'var(--warning)'
    : 'var(--danger)';

  return (
    <div className="tc-card relative overflow-hidden">
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px]"
        style={{ backgroundColor: accentColor, opacity: 0.8 }}
        aria-hidden="true"
      />

      <div className="px-5 py-4 pl-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className="h-9 w-9 rounded-[9px] border flex items-center justify-center shrink-0"
            style={getPillStyle(badgeStyle)}
          >
            {isVerified ? (
              <ShieldCheck className="h-4 w-4" />
            ) : isWarning ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em] flex items-center gap-1.5">
                <Leaf className="h-3.5 w-3.5 text-[var(--success)]" />
                TeleCRM vs Local Organic Reconciliation
              </h2>
              <span className={PILL_BASE_CLASSES} style={getPillStyle(badgeStyle)}>
                {isVerified && <CheckCircle2 className="h-3 w-3" />}
                {reconciliation.audit_status}
              </span>
            </div>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug">
              {reconciliation.reconciliation_detail}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-3 bg-[var(--bg-inset)] border border-[var(--border-default)] rounded-[8px] px-3 py-1.5 text-[12px] font-mono">
            <div>
              <span className="text-[var(--text-muted)] text-[10px] font-sans block leading-none">
                TeleCRM
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {reconciliation.telecrm_organic_leads}
              </span>
            </div>
            <span className="h-5 w-px bg-[var(--border-default)]" aria-hidden="true" />
            <div>
              <span className="text-[var(--text-muted)] text-[10px] font-sans block leading-none">
                Local DB
              </span>
              <span className="font-semibold text-[var(--success)] tabular-nums">
                {reconciliation.local_organic_leads}
              </span>
            </div>
            <span className="h-5 w-px bg-[var(--border-default)]" aria-hidden="true" />
            <div>
              <span className="text-[var(--text-muted)] text-[10px] font-sans block leading-none">
                Variance
              </span>
              <span
                className={`font-semibold tabular-nums ${
                  reconciliation.difference === 0
                    ? 'text-[var(--success)]'
                    : 'text-[var(--danger)]'
                }`}
              >
                {reconciliation.difference > 0
                  ? `+${reconciliation.difference}`
                  : reconciliation.difference}
              </span>
            </div>
          </div>

          <ExportButton reportType="reconciliation" label="Export" buttonSize="sm" />

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Refresh organic reconciliation audit"
            className="tc-btn-secondary p-1.5 cursor-pointer"
            title="Refresh reconciliation audit"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            aria-expanded={showDetails}
            className="tc-btn-secondary flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer"
          >
            <span>Audit Details</span>
            {showDetails ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {reconciliation.dual_scope_warning && (
        <div className="px-5 py-2.5 bg-[var(--accent-subtle)] border-t border-[var(--accent-border)] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#8BB3FA]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{reconciliation.dual_scope_warning}</span>
          </div>
          <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
            Independent Scopes Preserved
          </span>
        </div>
      )}

      {showDetails && (
        <div className="border-t border-[var(--border-subtle)] p-5 bg-[var(--bg-inset)] space-y-4 tc-fade-in">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
            {[
              { label: 'TeleCRM Fetched', value: reconciliation.records_fetched, color: 'var(--text-primary)' },
              {
                label: 'Organic Detected',
                value: reconciliation.organic_detected ?? reconciliation.unique_records,
                color: 'var(--accent-primary)',
              },
              {
                label: 'Persisted (Ins / Upd)',
                value: `${(reconciliation.organic_inserted ?? 0) + (reconciliation.organic_updated ?? 0)} (${reconciliation.organic_inserted ?? 0}/${reconciliation.organic_updated ?? 0})`,
                color: 'var(--success)',
              },
              {
                label: 'Quarantined Conflicts',
                value: reconciliation.organic_conflicts ?? 0,
                color: (reconciliation.organic_conflicts ?? 0) > 0 ? 'var(--warning)' : 'var(--success)',
              },
              {
                label: 'Failed / Skipped',
                value: `${reconciliation.organic_failed ?? 0} / ${reconciliation.organic_skipped ?? 0}`,
                color: (reconciliation.organic_failed ?? 0) > 0 ? 'var(--danger)' : 'var(--text-primary)',
              },
              {
                label: 'Duplicates / Missing',
                value: `${reconciliation.duplicate_records} / ${reconciliation.missing_records}`,
                color: 'var(--text-primary)',
              },
              {
                label: 'Sync Duration',
                value: reconciliation.sync_duration_seconds ? `${reconciliation.sync_duration_seconds}s` : '—',
                color: 'var(--text-primary)',
              },
              {
                label: 'Last Synchronized',
                value: reconciliation.last_sync_at || 'Not synced yet',
                color: 'var(--text-secondary)',
                small: true,
              },
            ].map((tile) => (
              <div
                key={tile.label}
                className="p-3 rounded-[9px] bg-[var(--bg-card)] border border-[var(--border-default)]"
              >
                <span className="text-[10.5px] text-[var(--text-muted)] block">{tile.label}</span>
                <span
                  className={`font-semibold font-mono tabular-nums mt-1 block truncate ${
                    tile.small ? 'text-[11.5px]' : 'text-[16px]'
                  }`}
                  style={{ color: tile.color }}
                >
                  {tile.value}
                </span>
              </div>
            ))}
          </div>

          {reconciliation.status_comparison && reconciliation.status_comparison.length > 0 && (
            <div className="border border-[var(--border-default)] rounded-[10px] overflow-hidden bg-[var(--bg-card)]">
              <div className="overflow-x-auto">
                <table className="w-full text-[12px] text-left border-collapse">
                  <thead className="bg-[#121A2C] text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] border-b border-[var(--border-subtle)]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Verified Status</th>
                      <th className="py-2.5 px-4 text-right font-medium">TeleCRM Count</th>
                      <th className="py-2.5 px-4 text-right font-medium">Local DB</th>
                      <th className="py-2.5 px-4 text-right font-medium">Variance</th>
                      <th className="py-2.5 px-4 text-center font-medium">Audit Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11.5px]">
                    {reconciliation.status_comparison
                      .filter((item) => item.db_count > 0 || item.telecrm_count > 0)
                      .map((item) => (
                        <tr
                          key={item.status}
                          className="hover:bg-[var(--bg-secondary)]/50 transition-colors"
                        >
                          <td className="py-2.5 px-4 flex items-center gap-2 text-[var(--text-primary)] font-sans">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: getStatusColor(item.status) }}
                            />
                            <span>{item.status}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right text-[var(--text-secondary)] tabular-nums">
                            {item.telecrm_count}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[var(--text-primary)] font-semibold tabular-nums">
                            {item.db_count}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums">
                            <span
                              className={
                                item.difference === 0
                                  ? 'text-[var(--success)]'
                                  : 'text-[var(--danger)]'
                              }
                            >
                              {item.difference === 0 ? '0' : item.difference}
                            </span>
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
        </div>
      )}
    </div>
  );
};
