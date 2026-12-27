import React from 'react';
import { Server, Info, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { LifecycleSyncStatusResponse } from '../../types/leadSummary';
import { getPillStyle, PILL_BASE_CLASSES } from '../../tokens';

interface LeadSummarySyncCoveragePanelProps {
  syncStatus?: LifecycleSyncStatusResponse;
  onSelectCampaign?: (campaignKey: string) => void;
}

export const LeadSummarySyncCoveragePanel: React.FC<LeadSummarySyncCoveragePanelProps> = ({
  syncStatus,
  onSelectCampaign,
}) => {
  if (!syncStatus) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Operational Counters */}
      <div className="tc-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Historical Synchronization &amp; Coverage Audit
            </h3>
            <span className={PILL_BASE_CLASSES} style={getPillStyle(syncStatus.status)}>
              {syncStatus.is_running ? <RefreshCw className="h-3 w-3 animate-spin" /> : null}
              {syncStatus.status}
            </span>
          </div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">
            Mode: <strong className="text-[var(--text-primary)]">{syncStatus.sync_mode || '—'}</strong> · Phase:{' '}
            <strong className="text-[var(--text-primary)]">{syncStatus.phase || '—'}</strong>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px]">
          {[
            { label: 'Stored Leads', val: syncStatus.leads_total_stored, color: 'var(--text-primary)' },
            { label: 'Campaigns Done', val: `${syncStatus.campaigns_completed}/${syncStatus.campaigns_total}`, color: 'var(--info)' },
            { label: 'Status Events', val: syncStatus.events_stored, color: 'var(--teal)' },
            { label: 'Complete History', val: syncStatus.complete_history_leads, color: 'var(--success)' },
            { label: 'No Events / Partial', val: syncStatus.no_transitions_recorded_leads + syncStatus.partial_history_leads + syncStatus.mismatch_leads, color: 'var(--warning)' },
            { label: 'Failed / Pending', val: syncStatus.failed_leads + syncStatus.pending_leads, color: syncStatus.failed_leads > 0 ? 'var(--danger)' : 'var(--text-secondary)' },
          ].map((tile) => (
            <div key={tile.label} className="p-3 rounded-[9px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
              <span className="text-[var(--text-muted)] block">{tile.label}</span>
              <span className="text-[18px] font-semibold font-mono tabular-nums mt-1 block" style={{ color: tile.color }}>
                {typeof tile.val === 'number' ? tile.val.toLocaleString() : tile.val}
              </span>
            </div>
          ))}
        </div>

        {syncStatus.detail_message && (
          <p className="text-[11.5px] font-mono text-[var(--text-secondary)] bg-[var(--bg-inset)] p-3 rounded-[8px] border border-[var(--border-subtle)]">
            {syncStatus.detail_message}
          </p>
        )}

        {syncStatus.last_error && (
          <div className="p-3 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[11.5px] text-[var(--danger)] font-mono flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{syncStatus.last_error}</span>
          </div>
        )}

        <div className="flex items-start gap-2 text-[11px] text-[var(--text-muted)] bg-[var(--bg-inset)]/60 p-3 rounded-[8px] border border-[var(--border-subtle)]">
          <Info className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <span>{syncStatus.api_capabilities_note}</span>
        </div>
      </div>

      {/* Per-Campaign Sync State Table */}
      <div className="tc-card overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)]">
          <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">
            Per-Campaign Backfill &amp; Activity Coverage ({syncStatus.campaigns.length})
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px] min-w-[900px]">
            <thead className="bg-[var(--bg-nav)] border-b border-[var(--border-default)] text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5">Campaign / Source</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Sync Status</th>
                <th className="px-3 py-2.5 text-right">Leads</th>
                <th className="px-3 py-2.5 text-right">Processed</th>
                <th className="px-3 py-2.5 text-right">With Events</th>
                <th className="px-3 py-2.5 text-right">Complete</th>
                <th className="px-3 py-2.5 text-right">Partial / No Ev</th>
                <th className="px-3 py-2.5 text-right">Unavailable</th>
                <th className="px-3 py-2.5 text-right">Events Stored</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {syncStatus.campaigns.map((c) => (
                <tr
                  key={c.campaign_key}
                  onClick={() => onSelectCampaign?.(c.campaign_key)}
                  className="hover:bg-[var(--bg-secondary)]/70 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-2.5 font-medium text-[var(--text-primary)] max-w-[300px] truncate" title={c.campaign_name}>
                    {c.campaign_name}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[10.5px] text-[var(--text-muted)]">{c.source_type}</td>
                  <td className="px-3 py-2.5">
                    <span className={PILL_BASE_CLASSES} style={getPillStyle(c.sync_status === 'SYNCED' ? 'positive' : c.sync_status === 'FAILED' ? 'negative' : 'warning')}>
                      {c.sync_status === 'SYNCED' ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {c.sync_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{c.leads_total.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{c.leads_processed.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--teal)]">{c.leads_with_events.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--success)]">{c.leads_complete.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--warning)]">{c.leads_partial.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--danger)]">{c.leads_unavailable.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#8BB3FA]">{c.events_stored.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
