import React, { useEffect } from 'react';
import { X, Search, ChevronLeft, ChevronRight, Phone, Leaf } from 'lucide-react';
import { PaginatedOrganicLeads } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';
import { EmptyState, Skeleton } from './ui/Primitives';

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
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#04070E]/78 backdrop-blur-sm tc-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-[14px] w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden tc-scale-in"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-nav)]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                <Leaf className="h-3 w-3" />
                Organic Leads
              </span>
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.015em]">
                {title}
              </h3>
            </div>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[11.5px] text-[var(--text-muted)] font-mono tabular-nums">
              Matches:{' '}
              <strong className="text-[var(--success)]">{leads?.total ?? 0}</strong>
            </span>
            <ExportButton
              reportType="organic-leads"
              cohortDate={drilldownParams?.cohortDate}
              currentStatus={drilldownParams?.currentStatus}
              assignee={drilldownParams?.assignee}
              search={search || undefined}
              label="Export Leads"
              buttonSize="sm"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="tc-btn-secondary p-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                onSearchChange(e.target.value);
                onPageChange(1);
              }}
              placeholder="Search by name, phone, email, or TeleCRM ID…"
              className="tc-input w-full pl-9 pr-3 py-2 text-[12.5px] focus:!border-[var(--success)] focus:!shadow-[0_0_0_3px_rgba(52,211,153,0.16)]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto min-h-[300px]">
          {isLoading ? (
            <div className="p-5 space-y-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-full rounded-[8px]" />
              ))}
            </div>
          ) : !leads || leads.items.length === 0 ? (
            <EmptyState
              icon={<Leaf className="h-5 w-5" />}
              title="No matching organic leads"
              description="Try changing your search filter."
            />
          ) : (
            <table className="w-full text-[12px] text-left border-collapse">
              <thead className="sticky top-0 bg-[#121A2C] text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] border-b border-[var(--border-default)] z-10">
                <tr>
                  <th className="py-3 px-4 font-medium">Lead Name &amp; Phone</th>
                  <th className="py-3 px-3 font-medium">TeleCRM ID</th>
                  <th className="py-3 px-3 font-medium">Created On (IST)</th>
                  <th className="py-3 px-3 font-medium">Current Status</th>
                  <th className="py-3 px-3 font-medium">Assignee</th>
                  <th className="py-3 px-3 font-medium">Organic Field</th>
                  <th className="py-3 px-4 font-medium">Campaign Info</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[12px]">
                {leads.items.map((lead) => {
                  const statusColor = getStatusColor(lead.current_status);

                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onLeadClick(lead.id)}
                      className="hover:bg-[#161F33]/65 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--text-primary)] group-hover:text-[var(--success)] transition">
                          {lead.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono flex items-center gap-1 mt-0.5 tabular-nums">
                          <Phone className="h-2.5 w-2.5" />
                          <span>{lead.phone}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px] text-[var(--text-secondary)]">
                        {lead.telecrm_lead_id}
                      </td>

                      <td className="py-3 px-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                        <div>{lead.created_on_ist}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Age: {lead.age_days}d
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-[11px] font-medium text-[var(--text-primary)] whitespace-nowrap">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: statusColor }}
                          />
                          {lead.current_status}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-[var(--text-secondary)] text-[12px]">
                        {lead.assignee_name || lead.assignee || 'Unassigned'}
                      </td>

                      <td className="py-3 px-3">
                        <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                          {lead.organic_lead_raw || 'Yes'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-[11px] text-[var(--text-muted)] max-w-[160px] truncate">
                        {lead.campaign_name || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {leads && leads.total_pages > 1 && (
          <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-nav)] flex items-center justify-between text-[12px] text-[var(--text-muted)]">
            <span className="font-mono">
              Page <strong className="text-[var(--text-primary)]">{leads.page}</strong> of{' '}
              {leads.total_pages} ({leads.total} total leads)
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={page <= 1}
                aria-label="Previous page"
                className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onPageChange(Math.min(leads.total_pages, page + 1))}
                disabled={page >= leads.total_pages}
                aria-label="Next page"
                className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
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
