import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Clock,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  ArrowRight,
  User,
  MessageCircle,
  Mail,
  Activity,
  Repeat,
  CheckCircle2,
  Info,
  Layers,
} from 'lucide-react';
import { api } from '../../services/api';
import { getPillStyle, getStatusColor, PILL_BASE_CLASSES } from '../../tokens';
import { Skeleton, ErrorState } from '../ui/Primitives';

interface LeadLifecycleTimelinePanelProps {
  lifecycleLeadId: number;
  telecrmLeadId: string;
  onRefreshLead?: (telecrmLeadId: string) => void;
  isRefreshingLead?: boolean;
}

export const LeadLifecycleTimelinePanel: React.FC<LeadLifecycleTimelinePanelProps> = ({
  lifecycleLeadId,
  telecrmLeadId,
  onRefreshLead,
  isRefreshingLead = false,
}) => {
  const [subTab, setSubTab] = useState<'status' | 'other' | 'comms'>('status');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['leadSummaryTimeline', lifecycleLeadId],
    queryFn: () => api.getLeadSummaryTimeline(lifecycleLeadId),
  });

  const {
    data: otherData,
    isLoading: isOtherLoading,
    isError: isOtherError,
  } = useQuery({
    queryKey: ['leadSummaryOtherActivities', lifecycleLeadId],
    queryFn: () => api.getLeadSummaryOtherActivities(lifecycleLeadId, 0, 10),
    enabled: subTab === 'other',
  });

  if (isLoading) {
    return (
      <div className="p-5 space-y-3 bg-[var(--bg-inset)] border-t border-[var(--border-subtle)]">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-4 bg-[var(--bg-inset)] border-t border-[var(--border-subtle)]">
        <ErrorState
          title="Could not load lead lifecycle timeline"
          message={(error as Error)?.message || 'Timeline unavailable'}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const { lead, events, campaigns, quality_notes, mismatch_detail, history_error, actor_resolution_note, communications } = data;

  return (
    <div className="bg-[var(--bg-inset)] border-t border-[var(--border-default)] p-5 space-y-4">
      {/* Header & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => setSubTab('status')}
              className={`px-3 py-1.5 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                subTab === 'status'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Status Transitions ({events.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('other')}
              className={`px-3 py-1.5 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                subTab === 'other'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <Activity className="h-3.5 w-3.5 text-[var(--teal)]" />
              Other Activities
            </button>
            <button
              type="button"
              onClick={() => setSubTab('comms')}
              className={`px-3 py-1.5 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                subTab === 'comms'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5 text-[var(--success)]" />
              CRM Comms ({communications.length})
            </button>
          </div>

          {campaigns.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] text-[var(--text-muted)] font-mono">
              <Layers className="h-3 w-3" />
              {campaigns.map((c) => (
                <span
                  key={c.campaign_key}
                  className="px-2 py-0.5 rounded-[5px] bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-secondary)]"
                >
                  {c.campaign_name}
                  {c.is_primary ? ' · Primary' : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {onRefreshLead && (
          <button
            type="button"
            disabled={isRefreshingLead}
            onClick={() => onRefreshLead(telecrmLeadId)}
            className="tc-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingLead ? 'animate-spin text-[var(--accent-primary)]' : ''}`} />
            {isRefreshingLead ? 'Syncing lead…' : 'Refresh From TeleCRM'}
          </button>
        )}
      </div>

      {/* Quality / Mismatch Warnings */}
      {(mismatch_detail || history_error || quality_notes.length > 0) && (
        <div className="p-3.5 rounded-[9px] bg-[var(--warning-bg)] border border-[var(--warning-border)] space-y-1.5 text-[11.5px]">
          <div className="flex items-center gap-2 font-semibold text-[var(--warning)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Data Quality &amp; Completeness Notes</span>
          </div>
          {mismatch_detail && <p className="text-[var(--text-secondary)]">{mismatch_detail}</p>}
          {history_error && <p className="text-[var(--danger)] font-mono">{history_error}</p>}
          {quality_notes.map((n, idx) => (
            <p key={idx} className="text-[var(--text-secondary)]">
              • {n}
            </p>
          ))}
        </div>
      )}

      {/* Tab 1: Verified Status Transitions */}
      {subTab === 'status' && (
        <div className="space-y-3">
          {/* Creation anchor card */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)] text-[11.5px]">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-indigo)]" />
              <span className="font-semibold text-[var(--text-primary)]">Lead Created (TeleCRM Anchor)</span>
              <span className="text-[var(--text-muted)] font-mono">
                {lead.original_created_at_ist || 'Timestamp unavailable'}
              </span>
            </div>
            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
              Fresh milestone source: <strong className="text-[var(--text-secondary)]">{lead.fresh_lead_timestamp_source}</strong>
            </span>
          </div>

          {events.length === 0 ? (
            <div className="p-6 rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--bg-card)]/60 text-center space-y-1.5">
              <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
                {lead.history_completeness === 'UNAVAILABLE'
                  ? 'Historical transitions unavailable due to provider error'
                  : lead.history_completeness === 'NOT_SYNCED'
                  ? 'Lifecycle history has not been synchronized yet'
                  : lead.current_status === 'Fresh Leads'
                  ? 'No stage transitions yet — verified Fresh Lead'
                  : `No STATUS_CHANGE events returned by TeleCRM for current status "${lead.current_status}"`}
              </p>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {lead.history_completeness === 'UNAVAILABLE'
                  ? 'Run "Retry Failed" or refresh this lead individually to re-fetch TeleCRM history.'
                  : 'Transition dates are never fabricated from the current status or sync date.'}
              </p>
            </div>
          ) : (
            <div className="relative pl-6 space-y-2.5 before:absolute before:left-[9px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--border-strong)]">
              {events.map((ev) => {
                const dotColor = getStatusColor(ev.new_status);
                return (
                  <div key={ev.id} className="relative">
                    <div
                      className={`absolute -left-[20px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-inset)] ${
                        ev.is_conversion_milestone ? 'scale-110' : ''
                      }`}
                      style={{ backgroundColor: dotColor }}
                    />
                    <div
                      className={`p-3.5 rounded-[10px] border space-y-2 ${
                        ev.is_conversion_milestone
                          ? 'bg-[var(--bg-card)] border-[var(--border-strong)]'
                          : 'bg-[var(--bg-card)]/75 border-[var(--border-default)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          <span className={PILL_BASE_CLASSES} style={getPillStyle(ev.previous_status || 'muted')}>
                            {ev.previous_status || ev.previous_status_raw || 'Initial'}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span className={PILL_BASE_CLASSES} style={getPillStyle(ev.new_status)}>
                            {ev.new_status}
                          </span>
                          {ev.new_status_raw && ev.new_status_raw !== ev.new_status && (
                            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                              ({ev.new_status_raw})
                            </span>
                          )}
                          {ev.is_repeated_target && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[var(--violet-bg)] border border-[var(--violet-border)] text-[var(--violet)] text-[10px] font-mono">
                              <Repeat className="h-2.5 w-2.5" />
                              Visit #{ev.occurrence_number}
                            </span>
                          )}
                          {ev.is_bulk_edit && (
                            <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--warning-bg)] border border-[var(--warning-border)] text-[var(--warning)] text-[10px] font-mono">
                              Bulk Edit
                            </span>
                          )}
                        </div>

                        <div className="text-right font-mono">
                          <span className="text-[11.5px] text-[#8BB3FA] font-medium block">
                            {ev.event_date_ist} · {ev.event_time_ist}
                          </span>
                          {ev.duration_since_previous && (
                            <span className="text-[10.5px] text-[var(--text-muted)]">
                              +{ev.duration_since_previous.display} since previous
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-[var(--text-muted)] font-mono pt-1 border-t border-[var(--border-subtle)]">
                        <span className="inline-flex items-center gap-1 text-[var(--success)]">
                          {ev.timestamp_verified ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3 text-[var(--warning)]" />
                          )}
                          {ev.timestamp_verified ? 'Verified TeleCRM Event' : 'Unverified Timestamp'}
                        </span>
                        <span>Source: {ev.event_source}</span>
                        {ev.telecrm_event_id && <span>Event ID: {ev.telecrm_event_id}</span>}
                        {ev.actor_id && (
                          <span className="inline-flex items-center gap-1" title={ev.actor_note || actor_resolution_note}>
                            <User className="h-3 w-3" />
                            Actor: {ev.actor_name || `${ev.actor_id.slice(0, 12)}…`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-start gap-2 text-[10.5px] text-[var(--text-muted)] pt-1">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-primary)]" />
            <span>{actor_resolution_note}</span>
          </div>
        </div>
      )}

      {/* Tab 2: On-Demand Non-Status TeleCRM Activities */}
      {subTab === 'other' && (
        <div className="space-y-2.5">
          <div className="text-[11px] text-[var(--text-muted)] font-mono">
            Non-status TeleCRM activities (calls, notes, WhatsApp, assignments) are retrieved on demand and never treated as stage transitions.
          </div>
          {isOtherLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : isOtherError || !otherData ? (
            <p className="text-[12px] text-[var(--danger)]">Unable to load non-status activities right now.</p>
          ) : otherData.error ? (
            <p className="text-[12px] text-[var(--warning)] font-mono">{otherData.error}</p>
          ) : otherData.items.length === 0 ? (
            <p className="text-[12px] text-[var(--text-muted)] py-4">No non-status activities returned in latest page.</p>
          ) : (
            <div className="space-y-2">
              {otherData.items.map((a, idx) => (
                <div
                  key={a.event_id || idx}
                  className="p-3 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] bg-[var(--bg-elevated)] text-[var(--teal)]">
                      {a.type}
                    </span>
                    <p className="text-[var(--text-secondary)] break-words mt-1">{a.summary}</p>
                  </div>
                  <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
                    {a.timestamp_ist || '—'}
                  </span>
                </div>
              ))}
              <p className="text-[10.5px] font-mono text-[var(--text-muted)]">
                Showing latest page ({otherData.items.length} non-status items out of {otherData.total_provider_actions} total provider actions).
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Linked Existing CRM Communication History */}
      {subTab === 'comms' && (
        <div className="space-y-2">
          {communications.length === 0 ? (
            <div className="p-5 rounded-[8px] bg-[var(--bg-card)]/60 border border-dashed border-[var(--border-default)] text-center text-[12px] text-[var(--text-muted)]">
              No linked dashboard Email/WhatsApp communications found for this lead.
            </div>
          ) : (
            communications.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-[8px] bg-[var(--bg-card)] border border-[var(--border-default)] space-y-1 text-[11.5px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {c.channel === 'email' ? (
                      <Mail className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    ) : (
                      <MessageCircle className="h-3.5 w-3.5 text-[var(--success)]" />
                    )}
                    <span className="font-medium text-[var(--text-primary)] capitalize">
                      {c.channel} ({c.direction})
                    </span>
                    <span className={PILL_BASE_CLASSES} style={getPillStyle(c.status)}>
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      {c.status}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] text-[var(--text-muted)]">{c.timestamp_ist}</span>
                </div>
                {c.subject && <p className="text-[var(--text-primary)] font-medium">{c.subject}</p>}
                {c.body_preview && <p className="text-[var(--text-secondary)] truncate">{c.body_preview}</p>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
