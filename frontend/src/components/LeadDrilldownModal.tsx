import React from 'react';
import { X, Search, Phone, Mail, User, ChevronRight, ChevronLeft } from 'lucide-react';
import { PaginatedLeads } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface LeadDrilldownModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  leads?: PaginatedLeads;
  isLoading: boolean;
  page: number;
  onPageChange: (page: number) => void;
  search: string;
  onSearchChange: (search: string) => void;
  onLeadClick: (leadId: number) => void;
  onAssigneeClick?: (assigneeId: string) => void;
  onClose: () => void;
  campaignId?: string;
  drilldownParams?: {
    cohortDate?: string;
    currentStatus?: string;
    assignee?: string;
    transitionFrom?: string;
    transitionTo?: string;
  };
}

export const LeadDrilldownModal: React.FC<LeadDrilldownModalProps> = ({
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
  onAssigneeClick,
  onClose,
  campaignId,
  drilldownParams,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-sm flex justify-end transition-opacity">
      <div className="w-full max-w-2xl bg-[#12151D] border-l border-[#242938] h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Modal Header — 16px Padding & Hairline Bottom Border */}
        <div className="p-4 border-b border-[#242938] flex items-center justify-between bg-[#12151D]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#E8EAED] tracking-tight">{title}</h2>
            {subtitle && <p className="text-[11px] text-[#5B8DEF] mt-0.5">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2">
            <ExportButton
              reportType="leads"
              campaignId={campaignId}
              cohortDate={drilldownParams?.cohortDate}
              currentStatus={drilldownParams?.currentStatus}
              assignee={drilldownParams?.assignee}
              transitionFrom={drilldownParams?.transitionFrom}
              transitionTo={drilldownParams?.transitionTo}
              search={search || undefined}
              label="Export Leads ▾"
              buttonSize="sm"
            />
            <button
              onClick={onClose}
              className="p-1 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Bar & Total */}
        <div className="p-3 border-b border-[#242938] bg-[#0B0E14] flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#565B68]" />
            <input
              type="text"
              placeholder="Search leads by name, phone, email, assignee..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-[#12151D] border border-[#242938] rounded-[6px] text-xs text-[#E8EAED] placeholder-[#565B68] focus:outline-none focus:border-[#5B8DEF]"
            />
          </div>
          <span className="text-[11px] font-medium text-[#8A8F9C] whitespace-nowrap font-mono">
            {leads?.total || 0} leads
          </span>
        </div>

        {/* Leads List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isLoading ? (
            <div className="py-20 text-center text-[#8A8F9C] text-xs animate-pulse font-mono">
              Loading matching leads...
            </div>
          ) : !leads || leads.items.length === 0 ? (
            <div className="py-20 text-center text-[#565B68] text-xs">
              No leads found matching this criteria.
            </div>
          ) : (
            leads.items.map((lead) => (
              <div
                key={lead.id}
                onClick={() => onLeadClick(lead.id)}
                className="p-3 rounded-[6px] bg-[#1A1E29]/60 border border-[#242938] hover:border-[#5B8DEF]/40 transition-colors cursor-pointer flex items-center justify-between group"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-[#E8EAED] group-hover:text-[#5B8DEF] transition-colors">
                      {lead.name || 'Unnamed Lead'}
                    </span>
                    <span className={PILL_BASE_CLASSES} style={getPillStyle(lead.current_status)}>
                      {lead.current_status}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-[#8A8F9C]">
                    {lead.phone && (
                      <span className="flex items-center gap-1 font-mono tabular-nums">
                        <Phone className="h-3 w-3 text-[#565B68]" /> {lead.phone}
                      </span>
                    )}
                    {lead.email && (
                      <span className="flex items-center gap-1 truncate max-w-[160px]">
                        <Mail className="h-3 w-3 text-[#565B68]" /> {lead.email}
                      </span>
                    )}
                    <span
                      className={`flex items-center gap-1 ${
                        onAssigneeClick && (lead.assignee_id || lead.assignee) && (lead.assignee || '').toLowerCase() !== 'unassigned'
                          ? 'hover:text-[#5B8DEF] hover:underline cursor-pointer'
                          : ''
                      }`}
                      onClick={(e) => {
                        if (
                          onAssigneeClick &&
                          (lead.assignee_id || lead.assignee) &&
                          (lead.assignee || '').toLowerCase() !== 'unassigned'
                        ) {
                          e.stopPropagation();
                          onAssigneeClick(lead.assignee_id ? String(lead.assignee_id) : lead.assignee);
                        }
                      }}
                      title={onAssigneeClick ? 'View Assignee Performance' : undefined}
                    >
                      <User className="h-3 w-3 text-[#565B68]" /> {lead.assignee_name || lead.assignee || 'Unassigned'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right text-[11px] text-[#565B68] font-mono tabular-nums">
                    <span>Created: {lead.created_on_ist.slice(0, 10)}</span>
                    <span className="block text-[#8A8F9C]">Age: {lead.age_days}d</span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#565B68] group-hover:text-[#E8EAED] transition-colors" />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination Controls */}
        {leads && leads.total_pages > 1 && (
          <div className="p-3 border-t border-[#242938] bg-[#0B0E14] flex items-center justify-between text-xs text-[#8A8F9C] font-mono">
            <span>
              Page {leads.page} of {leads.total_pages}
            </span>
            <div className="flex items-center gap-1">
              <button
                disabled={leads.page <= 1}
                onClick={() => onPageChange(page - 1)}
                className="p-1.5 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] disabled:opacity-30 text-[#E8EAED] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                disabled={leads.page >= leads.total_pages}
                onClick={() => onPageChange(page + 1)}
                className="p-1.5 rounded-[4px] bg-[#1A1E29] hover:bg-[#202533] disabled:opacity-30 text-[#E8EAED] cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
