// Communication types for email and WhatsApp messaging

export interface CommunicationTemplate {
  id: string;
  name: string;
  subject?: string; // email only
  body: string;
  channel: 'email' | 'whatsapp' | 'both';
}

export interface TemplatesResponse {
  email_templates: CommunicationTemplate[];
  whatsapp_templates: CommunicationTemplate[];
}

export interface SendEmailRequest {
  subject: string;
  body: string;
  template_id?: string;
  idempotency_key: string;
  override_recipient?: string;
}

export interface SendEmailResponse {
  status: 'sent' | 'failed' | 'queued';
  log_id: number;
  recipient: string;
  provider_message_id?: string;
  message: string;
}

export interface SendWhatsAppRequest {
  body: string;
  template_id?: string;
  idempotency_key: string;
  override_phone?: string;
}

export interface SendWhatsAppResponse {
  status: 'sent' | 'failed' | 'unknown';
  log_id: number;
  recipient: string;
  provider_message_id?: string;
  message: string;
}

export interface CommunicationLogItem {
  id: number;
  lead_id: number;
  channel: string;
  direction?: 'OUTBOUND' | 'INBOUND' | string;
  recipient: string;
  sender?: string;
  subject?: string;
  body?: string;
  template_id?: string;
  provider_message_id?: string;
  in_reply_to_message_id?: string;
  message_type?: string;
  idempotency_key: string;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'UNKNOWN' | 'RECEIVED' | string;
  failure_reason?: string;
  requested_at: string;
  sent_at?: string;
  received_at?: string;
  created_at: string;
  metadata?: Record<string, unknown> | null;
}

export interface CommunicationHistoryResponse {
  lead_id: number;
  total: number;
  items: CommunicationLogItem[];
}
