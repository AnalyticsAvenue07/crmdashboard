import React, { useState, useCallback, useEffect, useRef } from 'react';
import { 
  X, Phone, Mail, User, Calendar, Clock, ShieldCheck, 
  MessageCircle, Send, Check, CheckCheck, AlertCircle, AlertTriangle,
  XCircle, Loader2, ArrowUpRight, ArrowDownLeft, ChevronDown, ChevronUp, RefreshCw 
} from 'lucide-react';
import { LeadDetail } from '../types/dashboard';
import { CommunicationLogItem } from '../types/communication';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { api } from '../services/api';
import { SendEmailModal } from './SendEmailModal';
import { SendWhatsAppModal } from './SendWhatsAppModal';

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
  SENT: { label: 'Sent', color: '#3DD68C' },
  DELIVERED: { label: 'Delivered', color: '#2DD4BF' },
  RECEIVED: { label: 'Received', color: '#2DD4BF' },
  PENDING: { label: 'Pending', color: '#5B8DEF' },
  UNKNOWN: { label: 'Unknown', color: '#F0A25B' },
  FAILED: { label: 'Failed', color: '#F0655B' },
};

function renderStatusIcon(status: string) {
  switch (status) {
    case 'DELIVERED':
      return <CheckCheck className="h-2.5 w-2.5" />;
    case 'SENT':
      return <Check className="h-2.5 w-2.5" />;
    case 'PENDING':
      return <Clock className="h-2.5 w-2.5" />;
    case 'UNKNOWN':
      return <AlertTriangle className="h-2.5 w-2.5" />;
    case 'FAILED':
      return <XCircle className="h-2.5 w-2.5" />;
    default:
      return <ArrowUpRight className="h-2.5 w-2.5" />;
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
    setExpandedLogs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Fetch communication history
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

  // Reset history when lead changes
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

  // Auto-refresh communication history every 10 seconds while drawer is open
  useEffect(() => {
    if (!canCommunicate || !isOpen || !lead) return;
    const interval = setInterval(() => {
      loadHistory(lead.id, true);
    }, 10000);
    return () => clearInterval(interval);
  }, [canCommunicate, isOpen, lead, loadHistory]);

  const handleMessageSent = (logId: number) => {
    // Refresh history after a successful send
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
      } catch { /* use raw */ }
      setCommError(detail);
    } finally {
      setRetryingLogId(null);
      loadHistory(lead.id, true);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-sm flex justify-end">
        <div className="w-full max-w-xl bg-[#12151D] border-l border-[#242938] h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
          {/* Header — 16px Padding & Hairline Bottom Border */}
          <div className="p-4 border-b border-[#242938] flex items-center justify-between bg-[#12151D]">
            <div>
              <h2 className="text-[15px] font-semibold text-[#E8EAED] tracking-tight">
                {lead?.name || 'Lead Details'}
              </h2>
              <p className="text-[11px] text-[#5B8DEF] font-mono mt-0.5">
                TeleCRM ID: {lead?.telecrm_lead_id}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isLoading ? (
            <div className="py-20 text-center text-[#8A8F9C] text-xs animate-pulse font-mono">
              Loading lead profile and timeline...
            </div>
          ) : !lead ? (
            <div className="py-20 text-center text-[#565B68] text-xs">
              Lead not found.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Quick Profile Cards */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                  <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Current Status</span>
                  <span className="mt-1 inline-block">
                    <span className={PILL_BASE_CLASSES} style={getPillStyle(lead.current_status)}>
                      {lead.current_status}
                    </span>
                  </span>
                  <span className="block text-[10px] text-[#565B68] font-mono mt-1">
                    In status for {lead.days_in_current_status} days
                  </span>
                </div>
                <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                  <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Assignee</span>
                  {onAssigneeClick && lead.assignee ? (
                    <button
                      onClick={() => {
                        onAssigneeClick(lead.assignee_id ? String(lead.assignee_id) : lead.assignee);
                        onClose();
                      }}
                      className="font-semibold text-[#5B8DEF] hover:underline text-sm mt-1 block text-left truncate cursor-pointer"
                      title="View Assignee Performance"
                    >
                      {lead.assignee_name || lead.assignee || 'Unassigned'} →
                    </button>
                  ) : (
                    <span className="font-semibold text-[#E8EAED] text-sm mt-1 block">
                      {lead.assignee_name || lead.assignee || 'Unassigned'}
                    </span>
                  )}
                  <span className="block text-[10px] text-[#565B68] font-mono mt-1">
                    Total Lead Age: {lead.age_days} days
                  </span>
                </div>
              </div>

              {/* Contact Details */}
              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] space-y-2 text-xs">
                <h3 className="font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em]">Contact Information</h3>
                <div className="space-y-1 text-[#8A8F9C]">
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-[#565B68]" />
                    <span className="font-mono text-[#E8EAED] tabular-nums">{lead.phone || 'No phone'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-[#565B68]" />
                    <span className="text-[#E8EAED]">{lead.email || 'No email'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-[#565B68]" />
                    <span className="font-mono">{lead.created_on_ist}</span>
                  </div>
                </div>
              </div>

              {/* ── Communication Action Buttons (Admin & Super Admin only) ── */}
              {canCommunicate && (
              <>
              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] space-y-2">
                <h3 className="font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em]">
                  Send Message
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => setActiveModal('email')}
                    disabled={!lead.email}
                    title={!lead.email ? 'No email address on record' : `Send email to ${lead.email}`}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#5B8DEF]/10 hover:bg-[#5B8DEF]/20 text-[#5B8DEF] border border-[#5B8DEF]/30 hover:border-[#5B8DEF]/50 text-[12px] font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Send Email
                  </button>
                  <button
                    onClick={() => setActiveModal('whatsapp')}
                    disabled={!lead.phone}
                    title={!lead.phone ? 'No phone number on record' : `Send WhatsApp to ${lead.phone}`}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#3DD68C]/10 hover:bg-[#3DD68C]/20 text-[#3DD68C] border border-[#3DD68C]/30 hover:border-[#3DD68C]/50 text-[12px] font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send WhatsApp
                  </button>
                </div>
                {!lead.email && (
                  <p className="text-[10px] text-[#565B68]">Email button disabled — no email address on record.</p>
                )}
                {!lead.phone && (
                  <p className="text-[10px] text-[#565B68]">WhatsApp button disabled — no phone number on record.</p>
                )}
              </div>

              {/* ── Communication History ── */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em] flex items-center gap-1.5">
                    <Send className="h-3.5 w-3.5 text-[#5B8DEF]" />
                    Communication History
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => lead && loadHistory(lead.id)}
                      disabled={commLoading}
                      title="Refresh communication history"
                      className="p-1 rounded-[4px] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] transition cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`h-3 w-3 ${commLoading ? 'animate-spin text-[#5B8DEF]' : ''}`} />
                    </button>
                    <span className="text-[10px] text-[#8A8F9C] font-mono">
                      {commHistory.length} Records
                    </span>
                  </div>
                </div>

                {/* Filter Tabs */}
                {commHistory.length > 0 && (
                  <div className="flex items-center gap-1.5 pb-1">
                    <button
                      onClick={() => setChannelFilter('all')}
                      className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono transition cursor-pointer ${
                        channelFilter === 'all'
                          ? 'bg-[#5B8DEF]/20 text-[#5B8DEF] border border-[#5B8DEF]/40'
                          : 'bg-[#1A1E29]/60 text-[#8A8F9C] border border-[#242938] hover:text-[#E8EAED]'
                      }`}
                    >
                      All ({commHistory.length})
                    </button>
                    <button
                      onClick={() => setChannelFilter('email')}
                      className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono transition cursor-pointer flex items-center gap-1 ${
                        channelFilter === 'email'
                          ? 'bg-[#5B8DEF]/20 text-[#5B8DEF] border border-[#5B8DEF]/40'
                          : 'bg-[#1A1E29]/60 text-[#8A8F9C] border border-[#242938] hover:text-[#E8EAED]'
                      }`}
                    >
                      <Mail className="h-2.5 w-2.5" /> Email ({commHistory.filter(c => c.channel === 'email').length})
                    </button>
                    <button
                      onClick={() => setChannelFilter('whatsapp')}
                      className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono transition cursor-pointer flex items-center gap-1 ${
                        channelFilter === 'whatsapp'
                          ? 'bg-[#3DD68C]/20 text-[#3DD68C] border border-[#3DD68C]/40'
                          : 'bg-[#1A1E29]/60 text-[#8A8F9C] border border-[#242938] hover:text-[#E8EAED]'
                      }`}
                    >
                      <MessageCircle className="h-2.5 w-2.5" /> WhatsApp ({commHistory.filter(c => c.channel === 'whatsapp').length})
                    </button>
                  </div>
                )}

                {commLoading && commHistory.length === 0 && (
                  <div className="flex items-center gap-2 text-[11px] text-[#565B68] py-2">
                    <Loader2 className="h-3 w-3 animate-spin" /> Loading history…
                  </div>
                )}
                {commError && (
                  <p className="text-[11px] text-[#F0655B]">{commError}</p>
                )}
                {!commLoading && !commError && commHistory.length === 0 && (
                  <p className="text-[11px] text-[#565B68]">No messages yet (neither outgoing nor incoming).</p>
                )}
                {commHistory.length > 0 && (
                  <div className="space-y-2">
                    {commHistory
                      .filter(log => channelFilter === 'all' || log.channel === channelFilter)
                      .map(log => {
                        const isInbound = log.direction === 'INBOUND' || log.status === 'RECEIVED';
                        const st = STATUS_LABEL[log.status] || (
                          isInbound 
                            ? { label: 'Received', color: '#2DD4BF' } 
                            : { label: log.status, color: '#8A8F9C' }
                        );
                        const isExpanded = !!expandedLogs[log.id];
                        const bodyText = log.body || '';
                        const isLong = bodyText.length > 140;

                        return (
                          <div
                            key={log.id}
                            className={`p-2.5 rounded-[6px] border space-y-1.5 transition ${
                              isInbound 
                                ? 'bg-[#131A26]/80 border-[#2DD4BF]/25 hover:border-[#2DD4BF]/40' 
                                : 'bg-[#1A1E29]/60 border-[#242938] hover:border-[#2E3547]'
                            }`}
                          >
                            {/* Card Header: Channel | Direction/Status + Timestamp */}
                            <div className="flex items-center justify-between text-[11px]">
                              <div className="flex items-center gap-1.5">
                                {log.channel === 'email' ? (
                                  <Mail className="h-3 w-3 text-[#5B8DEF]" />
                                ) : (
                                  <MessageCircle className="h-3 w-3 text-[#3DD68C]" />
                                )}
                                <span className="font-semibold text-[#E8EAED] capitalize">
                                  {log.channel === 'email' ? 'Email' : 'WhatsApp'}
                                </span>
                                <span className="text-[#565B68] text-[10px]">|</span>
                                {isInbound ? (
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-[3px] font-mono font-medium flex items-center gap-1"
                                    style={{ color: '#2DD4BF', backgroundColor: '#2DD4BF18', border: '1px solid #2DD4BF33' }}
                                  >
                                    <ArrowDownLeft className="h-2.5 w-2.5" /> Received
                                  </span>
                                ) : (
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-[3px] font-mono font-medium flex items-center gap-1"
                                    style={{ color: st.color, backgroundColor: st.color + '18', border: `1px solid ${st.color}33` }}
                                  >
                                    {renderStatusIcon(log.status)} {st.label}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-[#565B68] font-mono">
                                {formatTimestamp(log.received_at || log.sent_at || log.requested_at)}
                              </span>
                            </div>

                            {/* Contact: From (inbound) or To (outbound) */}
                            <div className="text-[11px] text-[#8A8F9C] font-mono flex items-center gap-1">
                              <span className="text-[#565B68]">{isInbound ? 'From:' : 'To:'}</span>
                              <span className="text-[#E8EAED] truncate">
                                {isInbound ? (log.sender || log.recipient) : log.recipient}
                              </span>
                            </div>

                            {/* Subject (email only) */}
                            {log.subject && (
                              <div className="text-[11px] text-[#8A8F9C]">
                                <span className="text-[#565B68] font-mono text-[10px]">Subject: </span>
                                <span className="text-[#E8EAED] font-medium">{log.subject}</span>
                              </div>
                            )}

                            {/* Message Body */}
                            {bodyText && (
                              <div className="text-[11px] text-[#A0A5B5] bg-[#0E121A]/60 p-2 rounded-[4px] border border-[#202533]">
                                <span className="text-[#565B68] font-mono text-[10px] block mb-0.5">Message:</span>
                                <div className="whitespace-pre-wrap break-words font-sans text-[11px] text-[#D1D5DB] leading-relaxed">
                                  {isExpanded || !isLong ? bodyText : `${bodyText.slice(0, 140)}...`}
                                </div>
                                {isLong && (
                                  <button
                                    onClick={() => toggleExpand(log.id)}
                                    className="mt-1 text-[10px] text-[#5B8DEF] hover:underline flex items-center gap-0.5 cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <>Show less <ChevronUp className="h-2.5 w-2.5" /></>
                                    ) : (
                                      <>Show full message <ChevronDown className="h-2.5 w-2.5" /></>
                                    )}
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Failure reason + explicit retry for FAILED outbound WhatsApp */}
                            {log.failure_reason && (
                              <div className="text-[10px] text-[#F0655B] bg-[#F0655B]/10 p-1.5 rounded-[4px] border border-[#F0655B]/20 font-mono flex items-start justify-between gap-2">
                                <span className="break-words">Error: {log.failure_reason}</span>
                                {!isInbound && log.channel === 'whatsapp' && log.status === 'FAILED' && (
                                  <button
                                    onClick={() => handleRetryWhatsApp(log.id)}
                                    disabled={retryingLogId === log.id}
                                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#F0655B]/20 hover:bg-[#F0655B]/30 border border-[#F0655B]/40 text-[#F0655B] font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    {retryingLogId === log.id ? (
                                      <><Loader2 className="h-2.5 w-2.5 animate-spin" /> Retrying…</>
                                    ) : (
                                      <><RefreshCw className="h-2.5 w-2.5" /> Retry</>
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                            {!log.failure_reason && !isInbound && log.channel === 'whatsapp' && log.status === 'FAILED' && (
                              <div className="flex justify-end">
                                <button
                                  onClick={() => handleRetryWhatsApp(log.id)}
                                  disabled={retryingLogId === log.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#F0655B]/20 hover:bg-[#F0655B]/30 border border-[#F0655B]/40 text-[#F0655B] text-[10px] font-mono font-medium cursor-pointer disabled:opacity-50"
                                >
                                  {retryingLogId === log.id ? (
                                    <><Loader2 className="h-2.5 w-2.5 animate-spin" /> Retrying…</>
                                  ) : (
                                    <><RefreshCw className="h-2.5 w-2.5" /> Retry</>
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

              {/* Historical Status Timeline */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#E8EAED] text-[11px] uppercase tracking-[0.04em] flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#5B8DEF]" />
                    Reconstructed Status Timeline
                  </h3>
                  <span className="text-[10px] text-[#8A8F9C] font-mono">
                    {lead.timeline.length} Events Logged
                  </span>
                </div>

                <div className="relative pl-5 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-[#242938]">
                  {lead.timeline.map((item, idx) => (
                    <div key={idx} className="relative">
                      <div className="absolute -left-[19px] top-1.5 h-2 w-2 rounded-full bg-[#5B8DEF] ring-2 ring-[#12151D]" />
                      <div className="p-2.5 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#E8EAED]">
                            {item.previous_status ? `${item.previous_status} → ${item.status}` : item.status}
                          </span>
                          <span className="text-[10px] text-[#5B8DEF] font-mono">
                            {item.status_changed_at_ist}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-[#565B68]">
                          <span>Source: {item.source}</span>
                          <span className="flex items-center gap-1 text-[#3DD68C]">
                            <ShieldCheck className="h-3 w-3" /> Confidence: {item.history_confidence}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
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
