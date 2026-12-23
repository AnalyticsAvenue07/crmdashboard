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

/** Replace {{placeholder}} tokens for preview. */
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

/** Normalize phone to E.164 — mirrors backend logic for client-side display only. */
function normalizePhoneDisplay(raw: string): { phone: string | null; warning: string | null } {
  if (!raw || !raw.trim()) return { phone: null, warning: 'No phone number on record.' };
  const cleaned = raw.replace(/[\s\-(). ]+/g, '').trim();
  if (/^\+\d{7,15}$/.test(cleaned)) return { phone: cleaned, warning: null };
  if (/^00\d{7,13}$/.test(cleaned)) return { phone: '+' + cleaned.slice(2), warning: null };
  if (/^[6-9]\d{9}$/.test(cleaned)) return {
    phone: '+91' + cleaned,
    warning: `Inferred country code +91 (India). If incorrect, edit the number below.`,
  };
  return {
    phone: null,
    warning: `"${raw}" is ambiguous. Please enter the full international number (e.g. +919876543210).`,
  };
}

export const SendWhatsAppModal: React.FC<SendWhatsAppModalProps> = ({ isOpen, lead, onClose, onSent }) => {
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

  // Reset form when lead changes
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

  // Load templates once
  useEffect(() => {
    if (!isOpen) return;
    api.getCommunicationTemplates()
      .then(data => setTemplates(data.whatsapp_templates))
      .catch(() => {/* non-critical */});
  }, [isOpen]);

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find(t => t.id === templateId);
    if (tpl) setBody(tpl.body);
  };

  const rawPhone = phoneOverride.trim() || lead?.phone || '';
  const { phone: normalizedPhone, warning: phoneWarning } = normalizePhoneDisplay(rawPhone);

  const handleSend = useCallback(async () => {
    setError(null);
    setSuccess(null);

    if (!rawPhone) { setError('Phone number is required.'); return; }
    if (!body.trim()) { setError('Message body is required.'); return; }
    if (!lead) { setError('No lead selected.'); return; }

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
          `Status uncertain: the bridge timed out. Message may or may not have been delivered. ` +
          `Do NOT resend. Check communication history for status updates.`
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
      } catch { /* use raw message */ }
      setError(detail);
      notifyToast('error', 'WhatsApp Failed', detail);
      // Refresh communication history so the FAILED log entry (and its Retry action) appears immediately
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
    <div className="fixed inset-0 z-[60] bg-[#0B0E14]/90 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="w-full max-w-2xl bg-[#12151D] border border-[#242938] rounded-[8px] shadow-2xl flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-label="Send WhatsApp Message"
      >
        {/* Header */}
        <div className="p-4 border-b border-[#242938] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[#3DD68C]" />
            <div>
              <h2 className="text-[14px] font-semibold text-[#E8EAED] tracking-tight">Send WhatsApp</h2>
              <p className="text-[11px] text-[#3DD68C] font-mono mt-0.5">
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

          {/* Phone number */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
              Recipient Phone
            </label>
            <input
              type="tel"
              value={phoneOverride || lead?.phone || ''}
              onChange={e => {
                setPhoneOverride(e.target.value);
                setError(null);
              }}
              placeholder={lead?.phone || 'No phone on record — enter international format'}
              className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 text-[13px] text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#3DD68C] transition font-mono"
            />
            {phoneWarning && (
              <p className="text-[11px] text-[#5B8DEF] flex items-start gap-1">
                <AlertCircle className="h-3 w-3 shrink-0 mt-0.5" /> {phoneWarning}
              </p>
            )}
            {normalizedPhone && !phoneWarning && (
              <p className="text-[11px] text-[#3DD68C] font-mono">
                ✓ Normalized: {normalizedPhone}
              </p>
            )}
            {!lead?.phone && !phoneOverride && (
              <p className="text-[11px] text-[#F0655B] flex items-center gap-1">
                <AlertCircle className="h-3 w-3" /> No phone number on record for this lead.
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
                  className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 pr-8 text-[13px] text-[#E8EAED] appearance-none focus:outline-none focus:border-[#3DD68C] transition cursor-pointer"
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

          {/* Message body */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em]">
              Message <span className="text-[#F0655B]">*</span>
            </label>
            <textarea
              value={body}
              onChange={e => { setBody(e.target.value); setError(null); }}
              placeholder="Write your WhatsApp message here…"
              rows={7}
              maxLength={4096}
              className="w-full bg-[#1A1E29] border border-[#242938] rounded-[6px] px-3 py-2 text-[13px] text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#3DD68C] transition resize-y font-mono leading-relaxed"
            />
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-[#565B68]">{PLACEHOLDER_HINT}</p>
              <span className="text-[10px] text-[#565B68] font-mono">{body.length}/4096</span>
            </div>
          </div>

          {/* Preview */}
          <div>
            <button
              onClick={() => setShowPreview(p => !p)}
              className="text-[11px] text-[#3DD68C] hover:underline cursor-pointer"
            >
              {showPreview ? 'Hide Preview ▲' : 'Show Preview ▼'}
            </button>

            {showPreview && (
              <div className="mt-2 p-3 rounded-[6px] bg-[#0B0E14] border border-[#242938]">
                <p className="text-[10px] text-[#8A8F9C] uppercase tracking-[0.04em] mb-2">Preview</p>
                <pre className="text-[11px] text-[#8A8F9C] whitespace-pre-wrap font-mono leading-relaxed">
                  {resolvedBody || '—'}
                </pre>
              </div>
            )}
          </div>

          {/* Error / Success */}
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

        {/* Footer */}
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
            disabled={isSending || !!success || !rawPhone}
            className="flex items-center gap-2 px-4 py-2 text-[12px] font-semibold text-[#0B0E14] bg-[#3DD68C] hover:bg-[#34c47e] rounded-[6px] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
