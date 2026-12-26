import React, { useState, useEffect, useCallback } from 'react';
import { X, Mail, ChevronDown, Send, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { LeadDetail } from '../types/dashboard';
import { CommunicationTemplate } from '../types/communication';
import { api } from '../services/api';
import { notifyToast } from '../services/exportService';

interface SendEmailModalProps {
  isOpen: boolean;
  lead?: LeadDetail;
  onClose: () => void;
  onSent?: (logId: number) => void;
}

const PLACEHOLDER_HINT = 'Supported: {{name}}, {{email}}, {{phone}}, {{status}}, {{assignee}}';

function generateIdempotencyKey(): string {
  return `email_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function resolvePreview(text: string, lead?: LeadDetail): string {
  if (!lead || !text) return text;
  return text
    .replace(/\{\{name\}\}/g, lead.name || '[NAME_UNAVAILABLE]')
    .replace(/\{\{email\}\}/g, lead.email || '[EMAIL_UNAVAILABLE]')
    .replace(/\{\{phone\}\}/g, lead.phone || '[PHONE_UNAVAILABLE]')
    .replace(/\{\{status\}\}/g, lead.current_status || '[STATUS_UNAVAILABLE]')
    .replace(/\{\{assignee\}\}/g, lead.assignee_name || lead.assignee || '[ASSIGNEE_UNAVAILABLE]')
    .replace(/\{\{(\w+)\}\}/g, '[UNKNOWN:$1]');
}

function validateEmail(email: string): string | null {
  if (!email.trim()) return 'Email address is required.';
  const re = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  if (!re.test(email.trim())) return `"${email}" is not a valid email address.`;
  return null;
}

export const SendEmailModal: React.FC<SendEmailModalProps> = ({ isOpen, lead, onClose, onSent }) => {
  const [templates, setTemplates] = useState<CommunicationTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipientOverride, setRecipientOverride] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);
  const [formLeadId, setFormLeadId] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (lead && lead.id !== formLeadId) {
      setFormLeadId(lead.id);
      setSubject('');
      setBody('');
      setSelectedTemplateId('');
      setRecipientOverride('');
      setError(null);
      setSuccess(null);
      setShowPreview(false);
      setIdempotencyKey(generateIdempotencyKey());
    }
  }, [lead, formLeadId]);

  useEffect(() => {
    if (!isOpen) return;
    api
      .getCommunicationTemplates()
      .then((data) => setTemplates(data.email_templates))
      .catch(() => {
        // non-critical
      });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSending) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSending, onClose]);

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      setSubject(tpl.subject || '');
      setBody(tpl.body);
    }
  };

  const effectiveRecipient = recipientOverride.trim() || lead?.email || '';

  const handleSend = useCallback(async () => {
    setError(null);
    setSuccess(null);

    const emailErr = validateEmail(effectiveRecipient);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (!subject.trim()) {
      setError('Subject is required.');
      return;
    }
    if (!body.trim()) {
      setError('Message body is required.');
      return;
    }
    if (!lead) {
      setError('No lead selected.');
      return;
    }

    setIsSending(true);
    try {
      const resp = await api.sendEmail(lead.id, {
        subject: subject.trim(),
        body: body.trim(),
        idempotency_key: idempotencyKey,
        template_id: selectedTemplateId || undefined,
        override_recipient: recipientOverride.trim() || undefined,
      });

      setSuccess(`Email sent successfully to ${resp.recipient}.`);
      notifyToast('success', 'Email Sent', `Delivered to ${resp.recipient}`);
      onSent?.(resp.log_id);
      setIdempotencyKey(generateIdempotencyKey());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send email.';
      let detail = msg;
      try {
        const jsonPart = msg.replace(/^API Error \d+:\s*/, '');
        const parsed = JSON.parse(jsonPart);
        detail = parsed.detail || msg;
      } catch {
        // use raw message
      }
      setError(detail);
      notifyToast('error', 'Email Failed', detail);
    } finally {
      setIsSending(false);
    }
  }, [lead, subject, body, effectiveRecipient, idempotencyKey, selectedTemplateId, recipientOverride, onSent]);

  const handleClose = () => {
    if (isSending) return;
    onClose();
  };

  if (!isOpen) return null;

  const resolvedSubject = resolvePreview(subject, lead);
  const resolvedBody = resolvePreview(body, lead);

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#04070E]/82 backdrop-blur-sm flex items-center justify-center p-4 tc-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="w-full max-w-2xl bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-[14px] flex flex-col max-h-[90vh] overflow-hidden tc-scale-in"
        style={{ boxShadow: 'var(--shadow-modal)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Send Email"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-[9px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                Send Email
              </h2>
              <p className="text-[11.5px] text-[#8BB3FA] font-mono truncate">
                To: {lead?.name || 'Unknown Lead'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSending}
            aria-label="Close email dialog"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              Recipient email
            </label>
            <input
              type="email"
              value={recipientOverride || lead?.email || ''}
              onChange={(e) => {
                setRecipientOverride(e.target.value);
                setError(null);
              }}
              placeholder={lead?.email || 'No email on record'}
              className="tc-input w-full px-3.5 py-2.5 text-[13px]"
            />
            {!lead?.email && !recipientOverride && (
              <p className="text-[11.5px] text-[var(--danger)] flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" /> No email address on record for this lead.
              </p>
            )}
            {recipientOverride && recipientOverride !== lead?.email && (
              <p className="text-[11.5px] text-[var(--warning)]">
                Using override address — recorded email is {lead?.email || 'none'}.
              </p>
            )}
          </div>

          {templates.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                Template
              </label>
              <div className="relative">
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  className="tc-input w-full px-3.5 py-2.5 pr-9 text-[13px] appearance-none cursor-pointer"
                >
                  <option value="">— Select template —</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              Subject <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setError(null);
              }}
              placeholder="Enter email subject…"
              maxLength={500}
              className="tc-input w-full px-3.5 py-2.5 text-[13px]"
            />
            <p className="text-[11px] text-[var(--text-muted)]">{PLACEHOLDER_HINT}</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              Message <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setError(null);
              }}
              placeholder="Write your message here…"
              rows={8}
              maxLength={50000}
              className="tc-input w-full px-3.5 py-2.5 text-[12.5px] resize-y font-mono leading-relaxed"
            />
            <p className="text-[11px] text-[var(--text-muted)]">{PLACEHOLDER_HINT}</p>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="text-[12px] text-[#8BB3FA] hover:underline cursor-pointer"
            >
              {showPreview ? 'Hide preview ▲' : 'Show preview ▼'}
            </button>

            {showPreview && (
              <div className="mt-2 p-3.5 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] space-y-2 tc-fade-in">
                <p className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.05em] font-semibold">
                  Resolved Preview
                </p>
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  {resolvedSubject || '—'}
                </p>
                <pre className="text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap font-mono leading-relaxed">
                  {resolvedBody || '—'}
                </pre>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)]"
            >
              <AlertCircle className="h-4 w-4 text-[var(--danger)] shrink-0 mt-0.5" />
              <p className="text-[12px] text-[var(--danger)] leading-snug">{error}</p>
            </div>
          )}
          {success && (
            <div className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--success-bg)] border border-[var(--success-border)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--success)] shrink-0 mt-0.5" />
              <p className="text-[12px] text-[var(--success)] leading-snug">{success}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-nav)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSending}
            className="tc-btn-secondary px-4 py-2 text-[12.5px] font-medium cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={isSending || !!success}
            className="tc-btn-primary flex items-center gap-2 px-4 py-2 text-[12.5px] font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Sending…
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Send Email
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
