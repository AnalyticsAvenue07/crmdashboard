import React, { useState, useEffect, useCallback } from 'react';
import { X, MessageCircle, ChevronDown, Send, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { LeadDetail } from '../types/dashboard';
import { CommunicationTemplate } from '../types/communication';
import { api } from '../services/api';
import { notifyToast } from '../services/exportService';

interface SendWhatsAppModalProps {
  isOpen: boolean;
  lead?: LeadDetail;
  onClose: () => void;
  onSent?: (logId: number) => void;
}

const PLACEHOLDER_HINT = 'Supported: {{name}}, {{email}}, {{phone}}, {{status}}, {{assignee}}';

function generateIdempotencyKey(): string {
  return `wa_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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

function normalizePhoneDisplay(raw: string): { phone: string | null; warning: string | null } {
  if (!raw || !raw.trim()) return { phone: null, warning: 'No phone number on record.' };
  const cleaned = raw.replace(/[\s\-(). ]+/g, '').trim();
  if (/^\+\d{7,15}$/.test(cleaned)) return { phone: cleaned, warning: null };
  if (/^00\d{7,13}$/.test(cleaned)) return { phone: '+' + cleaned.slice(2), warning: null };
  if (/^[6-9]\d{9}$/.test(cleaned))
    return {
      phone: '+91' + cleaned,
      warning: 'Inferred country code +91 (India). If incorrect, edit the number below.',
    };
  return {
    phone: null,
    warning: `"${raw}" is ambiguous. Please enter the full international number (e.g. +919876543210).`,
  };
}

export const SendWhatsAppModal: React.FC<SendWhatsAppModalProps> = ({
  isOpen,
  lead,
  onClose,
  onSent,
}) => {
  const [templates, setTemplates] = useState<CommunicationTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [body, setBody] = useState('');
  const [phoneOverride, setPhoneOverride] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);
  const [formLeadId, setFormLeadId] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (lead && lead.id !== formLeadId) {
      setFormLeadId(lead.id);
      setBody('');
      setSelectedTemplateId('');
      setPhoneOverride('');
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
      .then((data) => setTemplates(data.whatsapp_templates))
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
    if (tpl) setBody(tpl.body);
  };

  const rawPhone = phoneOverride.trim() || lead?.phone || '';
  const { phone: normalizedPhone, warning: phoneWarning } = normalizePhoneDisplay(rawPhone);

  const handleSend = useCallback(async () => {
    setError(null);
    setSuccess(null);

    if (!rawPhone) {
      setError('Phone number is required.');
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
      const resp = await api.sendWhatsApp(lead.id, {
        body: body.trim(),
        idempotency_key: idempotencyKey,
        template_id: selectedTemplateId || undefined,
        override_phone: phoneOverride.trim() || undefined,
      });

      if (resp.status === 'sent') {
        setSuccess(`WhatsApp message sent successfully to ${resp.recipient}.`);
        notifyToast('success', 'WhatsApp Sent', `Delivered to ${resp.recipient}`);
        onSent?.(resp.log_id);
        setIdempotencyKey(generateIdempotencyKey());
      } else if (resp.status === 'unknown') {
        setError(
          'Status uncertain: the bridge timed out. Message may or may not have been delivered. ' +
            'Do NOT resend. Check communication history for status updates.',
        );
        notifyToast('error', 'WhatsApp Status Uncertain', 'Bridge timeout — do not retry.');
        onSent?.(resp.log_id);
        setIdempotencyKey(generateIdempotencyKey());
      } else {
        setError(resp.message || 'WhatsApp delivery failed.');
        notifyToast('error', 'WhatsApp Failed', resp.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send WhatsApp message.';
      let detail = msg;
      try {
        const jsonPart = msg.replace(/^API Error \d+:\s*/, '');
        const parsed = JSON.parse(jsonPart);
        detail = parsed.detail || msg;
      } catch {
        // use raw message
      }
      setError(detail);
      notifyToast('error', 'WhatsApp Failed', detail);
      if (lead) onSent?.(-1);
    } finally {
      setIsSending(false);
    }
  }, [lead, body, rawPhone, idempotencyKey, selectedTemplateId, phoneOverride, onSent]);

  const handleClose = () => {
    if (isSending) return;
    onClose();
  };

  if (!isOpen) return null;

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
        aria-label="Send WhatsApp Message"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-[9px] bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center text-[var(--success)] shrink-0">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                Send WhatsApp
              </h2>
              <p className="text-[11.5px] text-[var(--success)] font-mono truncate">
                To: {lead?.name || 'Unknown Lead'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSending}
            aria-label="Close WhatsApp dialog"
            className="tc-btn-secondary p-1.5 cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              Recipient phone
            </label>
            <input
              type="tel"
              value={phoneOverride || lead?.phone || ''}
              onChange={(e) => {
                setPhoneOverride(e.target.value);
                setError(null);
              }}
              placeholder={lead?.phone || 'No phone on record — enter international format'}
              className="tc-input w-full px-3.5 py-2.5 text-[13px] font-mono focus:!border-[var(--success)] focus:!shadow-[0_0_0_3px_rgba(52,211,153,0.16)]"
            />
            {phoneWarning && (
              <p className="text-[11.5px] text-[var(--warning)] flex items-start gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> {phoneWarning}
              </p>
            )}
            {normalizedPhone && !phoneWarning && (
              <p className="text-[11.5px] text-[var(--success)] font-mono">
                Normalized: {normalizedPhone}
              </p>
            )}
            {!lead?.phone && !phoneOverride && (
              <p className="text-[11.5px] text-[var(--danger)] flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" /> No phone number on record for this lead.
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
                  className="tc-input w-full px-3.5 py-2.5 pr-9 text-[13px] appearance-none cursor-pointer focus:!border-[var(--success)] focus:!shadow-[0_0_0_3px_rgba(52,211,153,0.16)]"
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
              Message <span className="text-[var(--danger)]">*</span>
            </label>
            <textarea
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setError(null);
              }}
              placeholder="Write your WhatsApp message here…"
              rows={7}
              maxLength={4096}
              className="tc-input w-full px-3.5 py-2.5 text-[12.5px] resize-y font-mono leading-relaxed focus:!border-[var(--success)] focus:!shadow-[0_0_0_3px_rgba(52,211,153,0.16)]"
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--text-muted)]">{PLACEHOLDER_HINT}</p>
              <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums shrink-0">
                {body.length}/4096
              </span>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="text-[12px] text-[var(--success)] hover:underline cursor-pointer"
            >
              {showPreview ? 'Hide preview ▲' : 'Show preview ▼'}
            </button>

            {showPreview && (
              <div className="mt-2 p-3.5 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] tc-fade-in">
                <p className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.05em] font-semibold mb-2">
                  Resolved Preview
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
            disabled={isSending || !!success || !rawPhone}
            className="flex items-center gap-2 px-4 py-2 text-[12.5px] font-semibold text-[#070B14] rounded-[8px] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-105"
            style={{
              background: 'linear-gradient(180deg, #42DF9F 0%, #2EC48A 100%)',
              boxShadow: '0 1px 0 rgba(255,255,255,0.25) inset, 0 4px 14px -4px rgba(52,211,153,0.45)',
            }}
          >
            {isSending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Sending…
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Send WhatsApp
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
