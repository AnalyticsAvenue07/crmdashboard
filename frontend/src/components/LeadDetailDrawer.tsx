import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  X,
  Phone,
  Mail,
  Calendar,
  Clock,
  ShieldCheck,
  MessageCircle,
  Send,
  Check,
  CheckCheck,
  AlertTriangle,
  XCircle,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Inbox,
} from 'lucide-react';
import { LeadDetail } from '../types/dashboard';
import { CommunicationLogItem } from '../types/communication';
import { getPillStyle, getStatusColor, PILL_BASE_CLASSES } from '../tokens';
import { getInitials } from '../lib/utils';
import { api } from '../services/api';
import { SendEmailModal } from './SendEmailModal';
import { SendWhatsAppModal } from './SendWhatsAppModal';
import { CopyButton, EmptyState, Skeleton } from './ui/Primitives';

interface LeadDetailDrawerProps {
  isOpen: boolean;
  lead?: LeadDetail;
  isLoading: boolean;
  onClose: () => void;
  onAssigneeClick?: (assigneeId: string) => void;
  canCommunicate?: boolean;
}

type ActiveModal = null | 'email' | 'whatsapp';

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  SENT: { label: 'Sent', color: '#34D399' },
  DELIVERED: { label: 'Delivered', color: '#2DD4BF' },
  RECEIVED: { label: 'Received', color: '#2DD4BF' },
  PENDING: { label: 'Pending', color: '#60A5FA' },
  UNKNOWN: { label: 'Unknown', color: '#F0B44C' },
  FAILED: { label: 'Failed', color: '#F16D6D' },
};

function renderStatusIcon(status: string) {
  switch (status) {
    case 'DELIVERED':
      return <CheckCheck className="h-3 w-3" />;
    case 'SENT':
      return <Check className="h-3 w-3" />;
    case 'PENDING':
      return <Clock className="h-3 w-3" />;
    case 'UNKNOWN':
      return <AlertTriangle className="h-3 w-3" />;
    case 'FAILED':
      return <XCircle className="h-3 w-3" />;
    default:
      return <ArrowUpRight className="h-3 w-3" />;
  }
}

function formatTimestamp(ts: string): string {
  try {
    const d = new Date(ts);
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
  } catch {
    return ts;
  }
}

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({
  isOpen,
  lead,
  isLoading,
  onClose,
  onAssigneeClick,
  canCommunicate = true,
}) => {
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [commHistory, setCommHistory] = useState<CommunicationLogItem[]>([]);
  const [commLoading, setCommLoading] = useState(false);
  const [commError, setCommError] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<'all' | 'email' | 'whatsapp'>('all');
  const [expandedLogs, setExpandedLogs] = useState<Record<number, boolean>>({});
  const [retryingLogId, setRetryingLogId] = useState<number | null>(null);

  const toggleExpand = (id: number) => {
    setExpandedLogs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Close drawer on Escape (only when child messaging modal isn't open)
  useEffect(() => {
    if (!isOpen || activeModal !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, activeModal, onClose]);

  const loadHistory = useCallback(async (leadId: number, silent = false) => {
    if (!silent) setCommLoading(true);
    setCommError(null);
    try {
      const resp = await api.getCommunicationHistory(leadId);
      setCommHistory(resp.items);
    } catch {
      if (!silent) setCommError('Could not load communication history.');
    } finally {
      if (!silent) setCommLoading(false);
    }
  }, []);

  const prevLeadId = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (canCommunicate && lead && lead.id !== prevLeadId.current) {
      prevLeadId.current = lead.id;
      setCommHistory([]);
      setCommError(null);
      setExpandedLogs({});
      loadHistory(lead.id);
    }
  }, [canCommunicate, lead, loadHistory]);

  useEffect(() => {
    if (!canCommunicate || !isOpen || !lead) return;
    const interval = setInterval(() => {
      loadHistory(lead.id, true);
    }, 10000);
    return () => clearInterval(interval);
  }, [canCommunicate, isOpen, lead, loadHistory]);

  const handleMessageSent = (_logId: number) => {
    if (lead) loadHistory(lead.id);
  };

  const handleRetryWhatsApp = async (logId: number) => {
    if (!lead || retryingLogId !== null) return;
    setRetryingLogId(logId);
    setCommError(null);
    try {
      await api.retryWhatsApp(lead.id, logId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Retry failed.';
      let detail = msg;
      try {
        const jsonPart = msg.replace(/^API Error \d+:\s*/, '');
        const parsed = JSON.parse(jsonPart);
        detail = parsed.detail || msg;
      } catch {
        // use raw message
      }
      setCommError(detail);
    } finally {
      setRetryingLogId(null);
      loadHistory(lead.id, true);
    }
  };

  if (!isOpen) return null;

  const filteredHistory = commHistory.filter(
    (log) => channelFilter === 'all' || log.channel === channelFilter,
  );

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-[#04070E]/75 backdrop-blur-sm flex justify-end tc-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lead?.name || 'Lead Details'}
          className="w-full max-w-[600px] bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col tc-slide-right"
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          {/* Sticky Profile Header */}
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="h-11 w-11 rounded-[12px] flex items-center justify-center font-mono font-semibold text-[13px] shrink-0 text-[#8BB3FA]"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(91,141,239,0.22) 0%, rgba(124,131,253,0.14) 100%)',
                  border: '1px solid rgba(91,141,239,0.35)',
                }}
              >
                {lead ? getInitials(lead.name) : '—'}
              </div>
              <div className="min-w-0">
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)] tracking-[-0.015em] truncate">
                  {isLoading ? 'Loading lead…' : lead?.name || 'Lead Details'}
                </h2>
                {lead?.telecrm_lead_id && (
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-[11.5px] text-[var(--text-muted)] font-mono truncate">
                      ID: <span className="text-[#8BB3FA]">{lead.telecrm_lead_id}</span>
                    </span>
                    <CopyButton value={lead.telecrm_lead_id} label="Copy TeleCRM ID" />
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close lead details"
              className="tc-btn-secondary p-1.5 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isLoading ? (
            <div className="flex-1 p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-20 rounded-[10px]" />
                <Skeleton className="h-20 rounded-[10px]" />
              </div>
              <Skeleton className="h-28 rounded-[10px]" />
              <Skeleton className="h-20 rounded-[10px]" />
              <Skeleton className="h-40 rounded-[10px]" />
            </div>
          ) : !lead ? (
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title="Lead not found"
              description="This lead record could not be loaded or is no longer available."
            />
          ) : (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Quick Profile Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                  <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-[0.05em] block">
                    Current Status
                  </span>
                  <div className="mt-2">
                    <span className={PILL_BASE_CLASSES} style={getPillStyle(lead.current_status)}>
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: getStatusColor(lead.current_status) }}
                      />
                      {lead.current_status}
                    </span>
                  </div>
                  <span className="block text-[11px] text-[var(--text-muted)] font-mono mt-2 tabular-nums">
                    In status for {lead.days_in_current_status}d
                  </span>
                </div>

                <div className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)]">
                  <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-[0.05em] block">
                    Assignee
                  </span>
                  {onAssigneeClick && lead.assignee ? (
                    <button
                      type="button"
                      onClick={() => {
                        onAssigneeClick(lead.assignee_id ? String(lead.assignee_id) : lead.assignee);
                        onClose();
                      }}
                      className="font-semibold text-[#8BB3FA] hover:text-white text-[14px] mt-1.5 inline-flex items-center gap-1 text-left truncate max-w-full cursor-pointer transition-colors"
                      title="View Assignee Performance"
                    >
                      <span className="truncate">{lead.assignee_name || lead.assignee || 'Unassigned'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  ) : (
                    <span className="font-semibold text-[var(--text-primary)] text-[14px] mt-1.5 block truncate">
                      {lead.assignee_name || lead.assignee || 'Unassigned'}
                    </span>
                  )}
                  <span className="block text-[11px] text-[var(--text-muted)] font-mono mt-2 tabular-nums">
                    Total lead age: {lead.age_days}d
                  </span>
                </div>
              </div>

              {/* Contact Information */}
              <div className="p-4 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] space-y-2.5">
                <h3 className="font-semibold text-[var(--text-primary)] text-[11px] uppercase tracking-[0.05em]">
                  Contact Information
                </h3>
                <div className="divide-y divide-[var(--border-subtle)] text-[12.5px]">
                  <div className="flex items-center justify-between gap-2 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Phone className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                      <span className="font-mono text-[var(--text-primary)] tabular-nums truncate">
                        {lead.phone || 'No phone on record'}
                      </span>
                    </div>
                    {lead.phone && <CopyButton value={lead.phone} label="Copy phone" />}
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Mail className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                      <span className="text-[var(--text-primary)] truncate">
                        {lead.email || 'No email on record'}
                      </span>
                    </div>
                    {lead.email && <CopyButton value={lead.email} label="Copy email" />}
                  </div>
                  <div className="flex items-center gap-2.5 py-2">
                    <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                    <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                      Created {lead.created_on_ist}
                    </span>
                  </div>
                </div>
              </div>

              {/* Communication Actions & History (Admin & Super Admin only) */}
              {canCommunicate && (
                <>
                  <div className="p-4 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] space-y-3">
                    <h3 className="font-semibold text-[var(--text-primary)] text-[11px] uppercase tracking-[0.05em]">
                      Send Message
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveModal('email')}
                        disabled={!lead.email}
                        title={
                          !lead.email
                            ? 'No email address on record'
                            : `Send email to ${lead.email}`
                        }
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[var(--accent-subtle)] hover:bg-[#5B8DEF]/18 text-[#8BB3FA] border border-[var(--accent-border)] text-[12.5px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Mail className="h-4 w-4" />
                        Send Email
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModal('whatsapp')}
                        disabled={!lead.phone}
                        title={
                          !lead.phone
                            ? 'No phone number on record'
                            : `Send WhatsApp to ${lead.phone}`
                        }
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[var(--success-bg)] hover:bg-[#34D399]/18 text-[var(--success)] border border-[var(--success-border)] text-[12.5px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Send WhatsApp
                      </button>
                    </div>
                    {(!lead.email || !lead.phone) && (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {!lead.email && !lead.phone
                          ? 'No email or phone number recorded for this lead.'
                          : !lead.email
                          ? 'Email disabled — no email address on record.'
                          : 'WhatsApp disabled — no phone number on record.'}
                      </p>
                    )}
                  </div>

                  {/* Communication History */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-[var(--text-primary)] text-[11px] uppercase tracking-[0.05em] flex items-center gap-2">
                        <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                        Communication History
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => lead && loadHistory(lead.id)}
                          disabled={commLoading}
                          title="Refresh communication history"
                          aria-label="Refresh communication history"
                          className="p-1.5 rounded-[6px] hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer disabled:opacity-40"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              commLoading ? 'animate-spin text-[var(--accent-primary)]' : ''
                            }`}
                          />
                        </button>
                        <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                          {commHistory.length} records
                        </span>
                      </div>
                    </div>

                    {commHistory.length > 0 && (
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-[8px] bg-[var(--bg-inset)] border border-[var(--border-default)]">
                        {(
                          [
                            { key: 'all', label: `All (${commHistory.length})` },
                            {
                              key: 'email',
                              label: `Email (${commHistory.filter((c) => c.channel === 'email').length})`,
                              icon: Mail,
                            },
                            {
                              key: 'whatsapp',
                              label: `WhatsApp (${commHistory.filter((c) => c.channel === 'whatsapp').length})`,
                              icon: MessageCircle,
                            },
                          ] as const
                        ).map((tab) => {
                          const active = channelFilter === tab.key;
                          const Icon = 'icon' in tab ? tab.icon : null;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setChannelFilter(tab.key)}
                              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium transition cursor-pointer inline-flex items-center gap-1.5 ${
                                active
                                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                              }`}
                            >
                              {Icon && <Icon className="h-3 w-3" />}
                              <span>{tab.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {commLoading && commHistory.length === 0 && (
                      <div className="space-y-2">
                        <Skeleton className="h-20 rounded-[10px]" />
                        <Skeleton className="h-20 rounded-[10px]" />
                      </div>
                    )}

                    {commError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 p-3 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[12px] text-[var(--danger)]"
                      >
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{commError}</span>
                      </div>
                    )}

                    {!commLoading && !commError && commHistory.length === 0 && (
                      <div className="rounded-[10px] border border-dashed border-[var(--border-default)] bg-[var(--bg-inset)]/60 py-8 px-4 text-center">
                        <MessageCircle className="h-5 w-5 text-[var(--text-muted)] mx-auto mb-2" />
                        <p className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                          No messages yet
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Send an email or WhatsApp message above to start a conversation.
                        </p>
                      </div>
                    )}

                    {commHistory.length > 0 && filteredHistory.length === 0 && (
                      <p className="text-[12px] text-[var(--text-muted)] py-4 text-center">
                        No {channelFilter} messages recorded for this lead.
                      </p>
                    )}

                    {filteredHistory.length > 0 && (
                      <div className="space-y-2.5">
                        {filteredHistory.map((log) => {
                          const isInbound = log.direction === 'INBOUND' || log.status === 'RECEIVED';
                          const st =
                            STATUS_LABEL[log.status] ||
                            (isInbound
                              ? { label: 'Received', color: '#2DD4BF' }
                              : { label: log.status, color: '#9BA7BC' });
                          const isExpanded = !!expandedLogs[log.id];
                          const bodyText = log.body || '';
                          const isLong = bodyText.length > 160;

                          return (
                            <div
                              key={log.id}
                              className={`p-3.5 rounded-[10px] border space-y-2 transition-colors ${
                                isInbound
                                  ? 'bg-[#0D1E27]/60 border-[#2DD4BF]/25 hover:border-[#2DD4BF]/40'
                                  : 'bg-[var(--bg-secondary)]/55 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {log.channel === 'email' ? (
                                    <Mail className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                                  ) : (
                                    <MessageCircle className="h-3.5 w-3.5 text-[var(--success)]" />
                                  )}
                                  <span className="font-semibold text-[var(--text-primary)] capitalize">
                                    {log.channel === 'email' ? 'Email' : 'WhatsApp'}
                                  </span>
                                  {isInbound ? (
                                    <span
                                      className="text-[10px] px-1.5 py-0.5 rounded-[5px] font-mono font-medium inline-flex items-center gap-1"
                                      style={{
                                        color: '#2DD4BF',
                                        backgroundColor: 'rgba(45,212,191,0.12)',
                                        border: '1px solid rgba(45,212,191,0.28)',
                                      }}
                                    >
                                      <ArrowDownLeft className="h-2.5 w-2.5" /> Received
                                    </span>
                                  ) : (
                                    <span
                                      className="text-[10px] px-1.5 py-0.5 rounded-[5px] font-mono font-medium inline-flex items-center gap-1"
                                      style={{
                                        color: st.color,
                                        backgroundColor: `${st.color}18`,
                                        border: `1px solid ${st.color}40`,
                                      }}
                                    >
                                      {renderStatusIcon(log.status)} {st.label}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10.5px] text-[var(--text-muted)] font-mono shrink-0">
                                  {formatTimestamp(log.received_at || log.sent_at || log.requested_at)}
                                </span>
                              </div>

                              <div className="text-[11.5px] text-[var(--text-secondary)] font-mono flex items-center gap-1.5 min-w-0">
                                <span className="text-[var(--text-muted)] shrink-0">
                                  {isInbound ? 'From:' : 'To:'}
                                </span>
                                <span className="text-[var(--text-primary)] truncate">
                                  {isInbound ? log.sender || log.recipient : log.recipient}
                                </span>
                              </div>

                              {log.subject && (
                                <div className="text-[12px]">
                                  <span className="text-[var(--text-muted)] font-mono text-[10.5px]">
                                    Subject:{' '}
                                  </span>
                                  <span className="text-[var(--text-primary)] font-medium">
                                    {log.subject}
                                  </span>
                                </div>
                              )}

                              {bodyText && (
                                <div className="bg-[var(--bg-inset)] p-3 rounded-[8px] border border-[var(--border-subtle)]">
                                  <div className="whitespace-pre-wrap break-words text-[12px] text-[var(--text-secondary)] leading-relaxed">
                                    {isExpanded || !isLong
                                      ? bodyText
                                      : `${bodyText.slice(0, 160)}…`}
                                  </div>
                                  {isLong && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(log.id)}
                                      className="mt-1.5 text-[11px] text-[#8BB3FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      {isExpanded ? (
                                        <>
                                          Show less <ChevronUp className="h-3 w-3" />
                                        </>
                                      ) : (
                                        <>
                                          Show full message <ChevronDown className="h-3 w-3" />
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}

                              {log.failure_reason && (
                                <div className="text-[11px] text-[var(--danger)] bg-[var(--danger-bg)] p-2.5 rounded-[7px] border border-[var(--danger-border)] font-mono flex items-start justify-between gap-2">
                                  <span className="break-words">Error: {log.failure_reason}</span>
                                  {!isInbound &&
                                    log.channel === 'whatsapp' &&
                                    log.status === 'FAILED' && (
                                      <button
                                        type="button"
                                        onClick={() => handleRetryWhatsApp(log.id)}
                                        disabled={retryingLogId === log.id}
                                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[var(--danger)]/15 hover:bg-[var(--danger)]/25 border border-[var(--danger-border)] text-[var(--danger)] font-medium cursor-pointer disabled:opacity-50"
                                      >
                                        {retryingLogId === log.id ? (
                                          <>
                                            <Loader2 className="h-3 w-3 animate-spin" /> Retrying…
                                          </>
                                        ) : (
                                          <>
                                            <RefreshCw className="h-3 w-3" /> Retry
                                          </>
                                        )}
                                      </button>
                                    )}
                                </div>
                              )}

                              {!log.failure_reason &&
                                !isInbound &&
                                log.channel === 'whatsapp' &&
                                log.status === 'FAILED' && (
                                  <div className="flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => handleRetryWhatsApp(log.id)}
                                      disabled={retryingLogId === log.id}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[var(--danger-bg)] hover:bg-[var(--danger)]/20 border border-[var(--danger-border)] text-[var(--danger)] text-[11px] font-mono font-medium cursor-pointer disabled:opacity-50"
                                    >
                                      {retryingLogId === log.id ? (
                                        <>
                                          <Loader2 className="h-3 w-3 animate-spin" /> Retrying…
                                        </>
                                      ) : (
                                        <>
                                          <RefreshCw className="h-3 w-3" /> Retry
                                        </>
                                      )}
                                    </button>
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Reconstructed Status Timeline */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[var(--text-primary)] text-[11px] uppercase tracking-[0.05em] flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Reconstructed Status Timeline
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    {lead.timeline.length} events
                  </span>
                </div>

                <div className="relative pl-6 space-y-2.5 before:absolute before:left-[9px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--border-default)]">
                  {lead.timeline.map((item, idx) => {
                    const dotColor = getStatusColor(item.status);
                    return (
                      <div key={idx} className="relative">
                        <div
                          className="absolute -left-[20px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-card)]"
                          style={{ backgroundColor: dotColor }}
                        />
                        <div className="p-3 rounded-[9px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                            <span className="font-medium text-[var(--text-primary)]">
                              {item.previous_status
                                ? `${item.previous_status} → ${item.status}`
                                : item.status}
                            </span>
                            <span className="text-[10.5px] text-[#8BB3FA] font-mono">
                              {item.status_changed_at_ist}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                            <span>Source: {item.source}</span>
                            <span className="inline-flex items-center gap-1 text-[var(--success)]">
                              <ShieldCheck className="h-3 w-3" />
                              Confidence: {item.history_confidence}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Email Modal */}
      <SendEmailModal
        isOpen={activeModal === 'email'}
        lead={lead}
        onClose={() => setActiveModal(null)}
        onSent={(logId) => {
          setActiveModal(null);
          handleMessageSent(logId);
        }}
      />

      {/* WhatsApp Modal */}
      <SendWhatsAppModal
        isOpen={activeModal === 'whatsapp'}
        lead={lead}
        onClose={() => setActiveModal(null)}
        onSent={(logId) => {
          setActiveModal(null);
          handleMessageSent(logId);
        }}
      />
    </>
  );
};
