import React from 'react';
import { X, Phone, Mail, User, Calendar, Clock, ShieldCheck, Leaf } from 'lucide-react';
import { OrganicLeadDetail } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';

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
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-xl bg-[#12151D] border-l border-[#242938] h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="p-4 border-b border-[#242938] flex items-center justify-between bg-[#12151D]">
          <div>
            <div className="flex items-center gap-2">
              <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                <Leaf className="h-3 w-3" />
                Organic Lead
              </span>
              <h2 className="text-[15px] font-semibold text-[#E8EAED] tracking-tight">
                {lead?.name || 'Organic Lead Details'}
              </h2>
            </div>
            <p className="text-[11px] text-[#3DD68C] font-mono mt-0.5">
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
            Loading organic lead profile and timeline...
          </div>
        ) : !lead ? (
          <div className="py-20 text-center text-[#565B68] text-xs">
            Organic Lead not found.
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
                {lead.telecrm_current_status_raw && lead.telecrm_current_status_raw !== lead.current_status && (
                  <span className="block text-[10px] text-[#8A8F9C] font-mono mt-1">
                    Raw: "{lead.telecrm_current_status_raw}"
                  </span>
                )}
              </div>

              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Organic Lead Field</span>
                <span className="mt-1 inline-block">
                  <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                    {lead.organic_lead_raw || 'Yes'}
                  </span>
                </span>
                <span className="block text-[10px] text-[#8A8F9C] font-mono mt-1">
                  Scope: Independent
                </span>
              </div>

              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Phone Number</span>
                <span className="text-[#E8EAED] font-mono font-medium mt-1 flex items-center gap-1.5">
                  <Phone className="h-3 w-3 text-[#8A8F9C]" />
                  {lead.phone || '—'}
                </span>
              </div>

              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Email Address</span>
                <span className="text-[#E8EAED] font-mono font-medium mt-1 flex items-center gap-1.5 truncate">
                  <Mail className="h-3 w-3 text-[#8A8F9C]" />
                  {lead.email || '—'}
                </span>
              </div>

              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Created On (IST)</span>
                <span className="text-[#E8EAED] font-mono font-medium mt-1 flex items-center gap-1.5">
                  <Calendar className="h-3 w-3 text-[#8A8F9C]" />
                  {lead.created_on_ist}
                </span>
                <span className="block text-[10px] text-[#565B68] font-mono mt-0.5">
                  Lead Age: {lead.age_days} days
                </span>
              </div>

              <div className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938]">
                <span className="text-[#8A8F9C] block text-[10px] uppercase tracking-[0.04em]">Assignee</span>
                <span className="text-[#E8EAED] font-medium mt-1 flex items-center gap-1.5 truncate">
                  <User className="h-3 w-3 text-[#8A8F9C]" />
                  {lead.assignee_name || lead.assignee || 'Unassigned'}
                </span>
              </div>
            </div>

            {/* Campaign Info if present */}
            {lead.campaign_name && (
              <div className="p-3 rounded-[6px] bg-[#1A1E29]/40 border border-[#242938] text-xs">
                <span className="text-[#8A8F9C] text-[10px] uppercase font-mono block">Campaign Metadata (Informational)</span>
                <span className="text-[#E8EAED] font-mono mt-0.5 block">{lead.campaign_name}</span>
                <span className="text-[10px] text-[#565B68] block mt-1">
                  * Note: Campaign membership does not control organic inclusion.
                </span>
              </div>
            )}

            {/* Chronological Status Timeline */}
            <div className="border border-[#242938] rounded-[6px] p-3 bg-[#12151D]">
              <h3 className="text-xs font-semibold text-[#E8EAED] uppercase tracking-[0.02em] mb-3 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#3DD68C]" />
                Status Change History Timeline
              </h3>

              {!lead.timeline || lead.timeline.length === 0 ? (
                <div className="text-[11px] text-[#8A8F9C]">No status history events recorded yet.</div>
              ) : (
                <div className="space-y-3 relative before:absolute before:inset-0 before:left-2.5 before:w-0.5 before:bg-[#242938]">
                  {lead.timeline.map((event, idx) => (
                    <div key={idx} className="flex items-start gap-3 relative pl-6">
                      <div className="absolute left-1.5 top-1.5 -translate-x-1/2 h-2 w-2 rounded-full bg-[#3DD68C] ring-4 ring-[#12151D]" />
                      <div className="flex-1 bg-[#1A1E29]/60 border border-[#242938] p-2.5 rounded-[6px] text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#E8EAED]">
                            {event.previous_status ? `${event.previous_status} → ${event.status}` : event.status}
                          </span>
                          <span className="text-[10px] text-[#8A8F9C] font-mono">
                            {event.status_changed_at_ist}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-[#565B68] font-mono">
                          <span>Source: {event.source}</span>
                          <span>•</span>
                          <span>Confidence: {event.history_confidence}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Raw JSON Data Drawer */}
            {lead.raw_data && (
              <details className="border border-[#242938] rounded-[6px] bg-[#12151D] text-xs p-3 cursor-pointer">
                <summary className="font-semibold text-[#8A8F9C] hover:text-[#E8EAED] transition">
                  Raw TeleCRM Lead Payload
                </summary>
                <pre className="mt-2 text-[10px] font-mono text-[#8A8F9C] bg-[#0B0E14] p-2.5 rounded-[4px] overflow-x-auto max-h-60">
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
