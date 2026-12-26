import React, { useEffect } from 'react';
import { X, Phone, Mail, User, Calendar, Clock, Leaf } from 'lucide-react';
import { OrganicLeadDetail } from '../types/dashboard';
import { getPillStyle, getStatusColor, PILL_BASE_CLASSES } from '../tokens';
import { CopyButton, EmptyState, Skeleton } from './ui/Primitives';

interface OrganicLeadDetailDrawerProps {
  isOpen: boolean;
  lead?: OrganicLeadDetail;
  isLoading: boolean;
  onClose: () => void;
}

export const OrganicLeadDetailDrawer: React.FC<OrganicLeadDetailDrawerProps> = ({
  isOpen,
  lead,
  isLoading,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04070E]/75 backdrop-blur-sm flex justify-end tc-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lead?.name || 'Organic Lead Details'}
        className="w-full max-w-xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col tc-slide-right"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 bg-[var(--bg-nav)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                <Leaf className="h-3 w-3" />
                Organic Lead
              </span>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)] tracking-[-0.015em] truncate">
                {isLoading ? 'Loading…' : lead?.name || 'Organic Lead Details'}
              </h2>
            </div>
            {lead?.telecrm_lead_id && (
              <div className="flex items-center gap-1 mt-1">
                <p className="text-[11.5px] text-[var(--success)] font-mono truncate">
                  TeleCRM ID: {lead.telecrm_lead_id}
                </p>
                <CopyButton value={lead.telecrm_lead_id} label="Copy TeleCRM ID" />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close organic lead drawer"
            className="tc-btn-secondary p-1.5 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex-1 p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-[10px]" />
              ))}
            </div>
            <Skeleton className="h-40 rounded-[10px]" />
          </div>
        ) : !lead ? (
          <EmptyState
            icon={<Leaf className="h-5 w-5" />}
            title="Organic Lead not found"
            description="This record could not be loaded."
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                  Current Status
                </span>
                <span className="mt-1.5 inline-block">
                  <span className={PILL_BASE_CLASSES} style={getPillStyle(lead.current_status)}>
                    {lead.current_status}
                  </span>
                </span>
                {lead.telecrm_current_status_raw &&
                  lead.telecrm_current_status_raw !== lead.current_status && (
                    <span className="block text-[10.5px] text-[var(--text-muted)] font-mono mt-1.5">
                      Raw: &ldquo;{lead.telecrm_current_status_raw}&rdquo;
                    </span>
                  )}
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                  Organic Lead Field
                </span>
                <span className="mt-1.5 inline-block">
                  <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                    {lead.organic_lead_raw || 'Yes'}
                  </span>
                </span>
                <span className="block text-[10.5px] text-[var(--text-muted)] font-mono mt-1.5">
                  Scope: Independent
                </span>
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                    Phone Number
                  </span>
                  <span className="text-[var(--text-primary)] font-mono font-medium mt-1 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {lead.phone || '—'}
                  </span>
                </div>
                {lead.phone && <CopyButton value={lead.phone} label="Copy phone" />}
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                    Email Address
                  </span>
                  <span className="text-[var(--text-primary)] font-mono font-medium mt-1 flex items-center gap-1.5 truncate">
                    <Mail className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    <span className="truncate">{lead.email || '—'}</span>
                  </span>
                </div>
                {lead.email && <CopyButton value={lead.email} label="Copy email" />}
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                  Created On (IST)
                </span>
                <span className="text-[var(--text-primary)] font-mono font-medium mt-1 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  {lead.created_on_ist}
                </span>
                <span className="block text-[10.5px] text-[var(--text-muted)] font-mono mt-1">
                  Lead Age: {lead.age_days} days
                </span>
              </div>

              <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                <span className="text-[var(--text-muted)] block text-[10.5px] uppercase tracking-[0.05em]">
                  Assignee
                </span>
                <span className="text-[var(--text-primary)] font-medium mt-1 flex items-center gap-1.5 truncate">
                  <User className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  {lead.assignee_name || lead.assignee || 'Unassigned'}
                </span>
              </div>
            </div>

            {lead.campaign_name && (
              <div className="p-3.5 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-[12px]">
                <span className="text-[var(--text-muted)] text-[10.5px] uppercase tracking-[0.05em] block">
                  Campaign Metadata (Informational)
                </span>
                <span className="text-[var(--text-primary)] font-mono mt-1 block">
                  {lead.campaign_name}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] block mt-1">
                  Campaign membership does not control organic inclusion.
                </span>
              </div>
            )}

            <div className="rounded-[10px] border border-[var(--border-default)] p-4 bg-[var(--bg-secondary)]/45">
              <h3 className="text-[11px] font-semibold text-[var(--text-primary)] uppercase tracking-[0.05em] mb-3.5 flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-[var(--success)]" />
                Status Change History Timeline
              </h3>

              {!lead.timeline || lead.timeline.length === 0 ? (
                <p className="text-[12px] text-[var(--text-muted)]">
                  No status history events recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5 relative pl-6 before:absolute before:left-[9px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--border-default)]">
                  {lead.timeline.map((event, idx) => (
                    <div key={idx} className="relative">
                      <div
                        className="absolute -left-[20px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-card)]"
                        style={{ backgroundColor: getStatusColor(event.status) }}
                      />
                      <div className="bg-[var(--bg-inset)] border border-[var(--border-default)] p-3 rounded-[9px] text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text-primary)]">
                            {event.previous_status
                              ? `${event.previous_status} → ${event.status}`
                              : event.status}
                          </span>
                          <span className="text-[10.5px] text-[var(--text-muted)] font-mono">
                            {event.status_changed_at_ist}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[10.5px] text-[var(--text-muted)] font-mono">
                          <span>Source: {event.source}</span>
                          <span>·</span>
                          <span>Confidence: {event.history_confidence}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {lead.raw_data && (
              <details className="border border-[var(--border-default)] rounded-[10px] bg-[var(--bg-inset)] text-[12px] p-3.5 cursor-pointer">
                <summary className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition">
                  Raw TeleCRM Lead Payload
                </summary>
                <pre className="mt-2.5 text-[10.5px] font-mono text-[var(--text-secondary)] bg-[var(--bg-page)] p-3 rounded-[7px] border border-[var(--border-subtle)] overflow-x-auto max-h-60">
                  {JSON.stringify(lead.raw_data, null, 2)}
                </pre>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
