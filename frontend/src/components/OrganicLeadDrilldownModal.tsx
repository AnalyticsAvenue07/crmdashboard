import React from 'react';
import { X, Search, ChevronLeft, ChevronRight, User, Phone, Mail, Calendar, Leaf } from 'lucide-react';
import { PaginatedOrganicLeads, OrganicLeadListItem } from '../types/dashboard';
import { getStatusColor, getStatusSemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface OrganicLeadDrilldownModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
  leads?: PaginatedOrganicLeads;
  isLoading: boolean;
  page: number;
  onPageChange: (newPage: number) => void;
  search: string;
  onSearchChange: (newSearch: string) => void;
  onLeadClick: (leadId: number) => void;
  onClose: () => void;
  drilldownParams?: {
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
  };
}

export const OrganicLeadDrilldownModal: React.FC<OrganicLeadDrilldownModalProps> = ({
  isOpen,
  title,
  subtitle,
  leads,
  isLoading,
  page,
  onPageChange,
  search,
  onSearchChange,
  onLeadClick,
  onClose,
  drilldownParams,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#12151D] border border-[#242938] rounded-[8px] w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-[#242938] flex items-center justify-between bg-[#1A1E29]/60">
          <div>
            <div className="flex items-center gap-2">
              <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                <Leaf className="h-3 w-3" />
                Organic Leads
              </span>
              <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-[0.01em]">
                {title}
              </h3>
            </div>
            <p className="text-[11px] text-[#8A8F9C] mt-0.5">{subtitle}</p>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[#8A8F9C] font-mono">
              Total Matches: <strong className="text-[#3DD68C]">{leads?.total ?? 0}</strong>
            </span>
            <ExportButton
              reportType="organic-leads"
              cohortDate={drilldownParams?.cohortDate}
              currentStatus={drilldownParams?.currentStatus}
              assignee={drilldownParams?.assignee}
              search={search || undefined}
              label="Export Leads ▾"
              buttonSize="sm"
            />
            <button
              onClick={onClose}
              className="p-1 rounded-[6px] hover:bg-[#242938] text-[#8A8F9C] hover:text-[#E8EAED] transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="p-3 border-b border-[#242938] bg-[#0B0E14] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8A8F9C]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                onSearchChange(e.target.value);
                onPageChange(1);
              }}
              placeholder="Search by name, phone, email, or TeleCRM ID..."
              className="w-full bg-[#12151D] border border-[#242938] rounded-[6px] pl-9 pr-3 py-1.5 text-xs text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#3DD68C] transition"
            />
          </div>
        </div>

        {/* Leads Table Container */}
        <div className="flex-1 overflow-y-auto min-h-[300px]">
          {isLoading ? (
            <div className="h-64 flex items-center justify-center text-xs text-[#8A8F9C]">
              Loading organic leads...
            </div>
          ) : !leads || leads.items.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-xs text-[#8A8F9C] gap-2">
              <Leaf className="h-8 w-8 text-[#565B68]" />
              <span>No matching organic leads found.</span>
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-[#1A1E29] text-[10px] text-[#8A8F9C] uppercase font-mono border-b border-[#242938] z-10">
                <tr>
                  <th className="py-2.5 px-3">Lead Name & Phone</th>
                  <th className="py-2.5 px-3">TeleCRM ID</th>
                  <th className="py-2.5 px-3">Created On (IST)</th>
                  <th className="py-2.5 px-3">Current Status</th>
                  <th className="py-2.5 px-3">Assignee</th>
                  <th className="py-2.5 px-3">Organic Field</th>
                  <th className="py-2.5 px-3">Campaign Info</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242938]/40 font-mono text-[11px]">
                {leads.items.map((lead) => {
                  const statusColor = getStatusColor(lead.current_status);

                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onLeadClick(lead.id)}
                      className="hover:bg-[#1A1E29]/60 transition-colors cursor-pointer group"
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-medium text-[#E8EAED] group-hover:text-[#3DD68C] transition">
                          {lead.name}
                        </div>
                        <div className="text-[10px] text-[#8A8F9C] font-mono flex items-center gap-1 mt-0.5">
                          <Phone className="h-2.5 w-2.5" />
                          <span>{lead.phone}</span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono text-[10px] text-[#8A8F9C]">
                        {lead.telecrm_lead_id}
                      </td>

                      <td className="py-2.5 px-3 text-[10px] text-[#8A8F9C]">
                        <div>{lead.created_on_ist}</div>
                        <div className="text-[9px] text-[#565B68]">Age: {lead.age_days}d</div>
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] bg-[#1A1E29] border border-[#242938] text-[10px] font-sans font-medium text-[#E8EAED]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: statusColor }}
                          />
                          {lead.current_status}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 font-sans text-[#8A8F9C] text-[11px]">
                        {lead.assignee_name || lead.assignee || 'Unassigned'}
                      </td>

                      <td className="py-2.5 px-3">
                        <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                          {lead.organic_lead_raw || 'Yes'}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 font-sans text-[10px] text-[#8A8F9C] max-w-[140px] truncate">
                        {lead.campaign_name || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Modal Pagination Footer */}
        {leads && leads.total_pages > 1 && (
          <div className="p-3 border-t border-[#242938] bg-[#1A1E29]/40 flex items-center justify-between text-xs text-[#8A8F9C]">
            <span className="font-mono text-[11px]">
              Page {leads.page} of {leads.total_pages} ({leads.total} total leads)
            </span>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={page <= 1}
                className="p-1 rounded-[4px] bg-[#12151D] border border-[#242938] hover:bg-[#202533] disabled:opacity-40 transition cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                onClick={() => onPageChange(Math.min(leads.total_pages, page + 1))}
                disabled={page >= leads.total_pages}
                className="p-1 rounded-[4px] bg-[#12151D] border border-[#242938] hover:bg-[#202533] disabled:opacity-40 transition cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
