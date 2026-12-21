import React, { useState, useEffect, useCallback } from 'react';
import { X, Mail, ChevronDown, Send, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { LeadDetail } from '../types/dashboard';
import { CommunicationTemplate } from '../types/communication';
import { api } from '../services/api';
import { notifyToast } from '../services/exportService';
import { TOKENS } from '../tokens';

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

/** Replace {{placeholder}} tokens with actual lead values for preview. */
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

  // Track lead ID to detect lead switching and reset form
  const [formLeadId, setFormLeadId] = useState<number | undefined>(undefined);

  // Reset form when lead changes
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

  // Load templates once
  useEffect(() => {
    if (!isOpen) return;
    api.getCommunicationTemplates()
      .then(data => setTemplates(data.email_templates))
      .catch(() => {/* non-critical */});
  }, [isOpen]);

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find(t => t.id === templateId);
    if (tpl) {
      setSubject(tpl.subject || '');
      setBody(tpl.body);
    }
  };

  const effectiveRecipient = recipientOverride.trim() || lead?.email || '';

  const handleSend = useCallback(async () => {
    setError(null);
    setSuccess(null);

    // Validation
    const emailErr = validateEmail(effectiveRecipient);
    if (emailErr) { setError(emailErr); return; }
    if (!subject.trim()) { setError('Subject is required.'); return; }
    if (!body.trim()) { setError('Message body is required.'); return; }
    if (!lead) { setError('No lead selected.'); return; }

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
      // Generate a new key for the next send
      setIdempotencyKey(generateIdempotencyKey());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send email.';
      // Extract detail from "API Error NNN: {...}" pattern
      let detail = msg;
      try {
        const jsonPart = msg.replace(/^API Error \d+:\s*/, '');
        const parsed = JSON.parse(jsonPart);
        detail = parsed.detail || msg;
      } catch { /* use raw message */ }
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
    <div className="fixed inset-0 z-[60] bg-[#0B0E14]/90 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="w-full max-w-2xl bg-[#12151D] border border-[#242938] rounded-[8px] shadow-2xl flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-label="Send Email"
      >
        {/* Header */}
        <div className="p-4 border-b border-[#242938] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[#5B8DEF]" />
            <div>
              <h2 className="text-[14px] font-semibold text-[#E8EAED] tracking-tight">Send Email</h2>
              <p className="text-[11px] text-[#5B8DEF] font-mono mt-0.5">
                To: {lead?.name || 'Unknown Lead'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={isSending}
            className="p-1 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">

          {/* Recipient */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
              Recipient Email
            </label>
            <input
              type="email"
              value={recipientOverride || lead?.email || ''}
              onChange={e => {
                setRecipientOverride(e.target.value);
                setError(null);
              }}
              placeholder={lead?.email || 'No email on record'}
              className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 text-[13px] text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#5B8DEF] transition"
            />
            {!lead?.email && !recipientOverride && (
              <p className="text-[11px] text-[#F0655B] flex items-center gap-1">
                <AlertCircle className="h-3 w-3" /> No email address on record for this lead.
              </p>
            )}
            {recipientOverride && recipientOverride !== lead?.email && (
              <p className="text-[11px] text-[#5B8DEF]">
                ⚠ Using override address — the lead's recorded email is: {lead?.email || 'none'}
              </p>
            )}
          </div>

          {/* Template selector */}
          {templates.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
                Template
              </label>
              <div className="relative">
                <select
                  value={selectedTemplateId}
                  onChange={e => handleTemplateChange(e.target.value)}
                  className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 pr-8 text-[13px] text-[#E8EAED] appearance-none focus:outline-none focus:border-[#5B8DEF] transition cursor-pointer"
                >
                  <option value="">— Select template —</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#565B68] pointer-events-none" />
              </div>
            </div>
          )}

          {/* Subject */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
              Subject <span className="text-[#F0655B]">*</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={e => { setSubject(e.target.value); setError(null); }}
              placeholder="Enter email subject…"
              maxLength={500}
              className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 text-[13px] text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#5B8DEF] transition"
            />
            <p className="text-[10px] text-[#565B68]">{PLACEHOLDER_HINT}</p>
          </div>

          {/* Body */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
              Message <span className="text-[#F0655B]">*</span>
            </label>
            <textarea
              value={body}
              onChange={e => { setBody(e.target.value); setError(null); }}
              placeholder="Write your message here…"
              rows={8}
              maxLength={50000}
              className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 text-[13px] text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#5B8DEF] transition resize-y font-mono leading-relaxed"
            />
            <p className="text-[10px] text-[#565B68]">{PLACEHOLDER_HINT}</p>
          </div>

          {/* Preview toggle */}
          <div>
            <button
              onClick={() => setShowPreview(p => !p)}
              className="text-[11px] text-[#5B8DEF] hover:underline cursor-pointer"
            >
              {showPreview ? 'Hide Preview ▲' : 'Show Preview ▼'}
            </button>

            {showPreview && (
              <div className="mt-2 p-3 rounded-[6px] bg-[#0B0E14] border border-[#242938] space-y-2">
                <p className="text-[10px] text-[#8A8F9C] uppercase tracking-[0.04em]">Preview</p>
                <p className="text-[12px] font-semibold text-[#E8EAED]">{resolvedSubject || '—'}</p>
                <pre className="text-[11px] text-[#8A8F9C] whitespace-pre-wrap font-mono leading-relaxed">
                  {resolvedBody || '—'}
                </pre>
              </div>
            )}
          </div>

          {/* Error / Success feedback */}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-[6px] bg-[#F0655B]/10 border border-[#F0655B]/30">
              <AlertCircle className="h-4 w-4 text-[#F0655B] shrink-0 mt-0.5" />
              <p className="text-[12px] text-[#F0655B] leading-snug">{error}</p>
            </div>
          )}
          {success && (
            <div className="flex items-start gap-2 p-3 rounded-[6px] bg-[#3DD68C]/10 border border-[#3DD68C]/30">
              <CheckCircle2 className="h-4 w-4 text-[#3DD68C] shrink-0 mt-0.5" />
              <p className="text-[12px] text-[#3DD68C] leading-snug">{success}</p>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-[#242938] flex items-center justify-end gap-3">
          <button
            onClick={handleClose}
            disabled={isSending}
            className="px-4 py-2 text-[12px] font-medium text-[#8A8F9C] hover:text-[#E8EAED] bg-[#1A1E29] hover:bg-[#202533] border border-[#242938] rounded-[6px] transition cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={isSending || !!success}
            className="flex items-center gap-2 px-4 py-2 text-[12px] font-semibold text-white bg-[#5B8DEF] hover:bg-[#4C7FE5] rounded-[6px] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
