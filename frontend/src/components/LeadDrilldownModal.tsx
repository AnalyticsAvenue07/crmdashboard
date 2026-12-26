import React from 'react';
import { X, Search, Phone, Mail, User, ChevronRight, ChevronLeft, UserSearch } from 'lucide-react';
import { PaginatedLeads } from '../types/dashboard';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { getInitials } from '../lib/utils';
import { ExportButton } from './ExportButton';
import { EmptyState, Skeleton } from './ui/Primitives';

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
  React.useEffect(() => {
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
      className="fixed inset-0 z-50 bg-[#04070E]/75 backdrop-blur-sm flex justify-end tc-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full flex flex-col tc-slide-right"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start sm:items-center justify-between gap-3 bg-[var(--bg-nav)]">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)] tracking-[-0.015em] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12px] text-[var(--accent-primary)] mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ExportButton
              reportType="leads"
              campaignId={campaignId}
              cohortDate={drilldownParams?.cohortDate}
              currentStatus={drilldownParams?.currentStatus}
              assignee={drilldownParams?.assignee}
              transitionFrom={drilldownParams?.transitionFrom}
              transitionTo={drilldownParams?.transitionTo}
              search={search || undefined}
              label="Export Leads"
              buttonSize="sm"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leads panel"
              className="tc-btn-secondary p-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Bar & Total */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search leads by name, phone, email, assignee…"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="tc-input w-full pl-9 pr-4 py-2 text-[12.5px]"
            />
          </div>
          <span className="text-[11.5px] font-medium text-[var(--text-muted)] whitespace-nowrap font-mono tabular-nums">
            <strong className="text-[var(--text-primary)]">{leads?.total || 0}</strong> leads
          </span>
        </div>

        {/* Leads List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/40 border border-[var(--border-subtle)] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 flex-1">
                  <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-56" />
                  </div>
                </div>
                <Skeleton className="h-3 w-20" />
              </div>
            ))
          ) : !leads || leads.items.length === 0 ? (
            <EmptyState
              icon={<UserSearch className="h-5 w-5" />}
              title="No matching leads"
              description="Try adjusting your search query or clearing the active filters."
            />
          ) : (
            leads.items.map((lead) => (
              <div
                key={lead.id}
                onClick={() => onLeadClick(lead.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onLeadClick(lead.id);
                  }
                }}
                className="p-3.5 rounded-[10px] bg-[var(--bg-secondary)]/55 border border-[var(--border-default)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)]/70 transition-all cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-9 w-9 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center text-[11px] font-semibold font-mono text-[var(--text-secondary)] shrink-0">
                    {getInitials(lead.name)}
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[#8BB3FA] transition-colors truncate">
                        {lead.name || 'Unnamed Lead'}
                      </span>
                      <span className={PILL_BASE_CLASSES} style={getPillStyle(lead.current_status)}>
                        {lead.current_status}
                      </span>
                    </div>
                    <div className="flex items-center flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-[var(--text-muted)]">
                      {lead.phone && (
                        <span className="flex items-center gap-1 font-mono tabular-nums">
                          <Phone className="h-3 w-3 shrink-0" /> {lead.phone}
                        </span>
                      )}
                      {lead.email && (
                        <span className="flex items-center gap-1 truncate max-w-[180px]">
                          <Mail className="h-3 w-3 shrink-0" /> {lead.email}
                        </span>
                      )}
                      <span
                        className={`flex items-center gap-1 ${
                          onAssigneeClick &&
                          (lead.assignee_id || lead.assignee) &&
                          (lead.assignee || '').toLowerCase() !== 'unassigned'
                            ? 'hover:text-[#8BB3FA] hover:underline cursor-pointer'
                            : ''
                        }`}
                        onClick={(e) => {
                          if (
                            onAssigneeClick &&
                            (lead.assignee_id || lead.assignee) &&
                            (lead.assignee || '').toLowerCase() !== 'unassigned'
                          ) {
                            e.stopPropagation();
                            onAssigneeClick(
                              lead.assignee_id ? String(lead.assignee_id) : lead.assignee,
                            );
                          }
                        }}
                        title={onAssigneeClick ? 'View Assignee Performance' : undefined}
                      >
                        <User className="h-3 w-3 shrink-0" />{' '}
                        {lead.assignee_name || lead.assignee || 'Unassigned'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:block text-right text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    <span>{lead.created_on_ist.slice(0, 10)}</span>
                    <span className="block text-[var(--text-secondary)]">Age: {lead.age_days}d</span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {leads && leads.total_pages > 1 && (
          <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center justify-between text-[12px] text-[var(--text-muted)] font-mono">
            <span>
              Page <strong className="text-[var(--text-primary)]">{leads.page}</strong> of{' '}
              {leads.total_pages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={leads.page <= 1}
                onClick={() => onPageChange(page - 1)}
                aria-label="Previous page"
                className="tc-btn-secondary p-1.5 disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={leads.page >= leads.total_pages}
                onClick={() => onPageChange(page + 1)}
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
