import React, { useEffect } from 'react';
import { X, ShieldCheck, Clock, ArrowUpRight, Info } from 'lucide-react';
import { AssigneeDetailResponse } from '../types/dashboard';
import { AssigneeStatusChart } from './AssigneeStatusChart';
import { AssigneeCohortChart } from './AssigneeCohortChart';
import { AssigneeStatusMatrix } from './AssigneeStatusMatrix';
import { AssigneeTransitionChart } from './AssigneeTransitionChart';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { getInitials } from '../lib/utils';
import { ExportButton } from './ExportButton';
import { Skeleton } from './ui/Primitives';

interface Props {
  isOpen: boolean;
  assigneeDetail?: AssigneeDetailResponse;
  isLoading: boolean;
  onClose: () => void;
  onDrilldown: (params: {
    assignee: string;
    currentStatus?: string;
    cohortDate?: string;
    transitionFrom?: string;
    transitionTo?: string;
    title?: string;
  }) => void;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
}

export const AssigneeDetailDrawer: React.FC<Props> = ({
  isOpen,
  assigneeDetail,
  isLoading,
  onClose,
  onDrilldown,
  campaignId,
  startDate,
  endDate,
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
      className="fixed inset-0 z-50 overflow-hidden flex justify-end tc-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={assigneeDetail?.assignee_name || 'Assignee Performance Detail'}
    >
      <div
        className="fixed inset-0 bg-[#04070E]/75 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        className="relative z-10 w-full max-w-5xl bg-[var(--bg-page)] border-l border-[var(--border-default)] flex flex-col h-full overflow-y-auto tc-slide-right"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 bg-[var(--bg-nav)]/95 backdrop-blur-md border-b border-[var(--border-default)] px-6 py-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="h-11 w-11 rounded-[12px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center font-mono font-semibold text-[13px] text-[#8BB3FA] shrink-0">
                {assigneeDetail ? getInitials(assigneeDetail.assignee_name) : '—'}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10.5px] uppercase font-mono tracking-[0.06em] font-semibold text-[var(--accent-primary)]">
                    Assignee Performance Detail
                  </span>
                  <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                    <ShieldCheck className="h-3 w-3" />
                    Live Verified
                  </span>
                </div>
                <h2 className="text-[20px] font-semibold text-[var(--text-primary)] tracking-[-0.02em] truncate">
                  {isLoading ? 'Loading assignee…' : assigneeDetail?.assignee_name}
                </h2>
                {assigneeDetail?.telecrm_assignee_id && (
                  <p className="text-[11.5px] font-mono text-[var(--text-muted)]">
                    TeleCRM ID: {assigneeDetail.telecrm_assignee_id}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {assigneeDetail && (
                <>
                  <ExportButton
                    reportType="assignees"
                    campaignId={campaignId}
                    assigneeId={assigneeDetail.assignee_id}
                    startDate={startDate}
                    endDate={endDate}
                    label="Export Report"
                    buttonSize="sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onDrilldown({
                        assignee: assigneeDetail.assignee_id,
                        title: `All ${assigneeDetail.total_leads} leads for ${assigneeDetail.assignee_name}`,
                      })
                    }
                    className="tc-btn-primary px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>View All Leads ({assigneeDetail.total_leads})</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close assignee details"
                className="tc-btn-secondary p-1.5 cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {assigneeDetail && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-[var(--border-subtle)] text-[12px]">
              <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-[9px] p-3">
                <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] block">
                  Assigned Leads
                </span>
                <span className="text-[20px] font-semibold font-mono text-[var(--text-primary)] tabular-nums mt-0.5 block">
                  {assigneeDetail.total_leads}
                </span>
              </div>

              <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-[9px] p-3">
                <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] block">
                  Campaign Share
                </span>
                <span className="text-[20px] font-semibold font-mono text-[#8BB3FA] tabular-nums mt-0.5 block">
                  {assigneeDetail.percentage_of_campaign.toFixed(1)}%
                </span>
              </div>

              <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-[9px] p-3 col-span-2">
                <span className="text-[10.5px] text-[var(--text-muted)] uppercase tracking-[0.04em] block">
                  Data As Of (IST)
                </span>
                <span className="text-[12.5px] font-mono text-[var(--text-primary)] flex items-center gap-1.5 mt-1.5">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  {assigneeDetail.data_as_of}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 flex-1">
          {isLoading || !assigneeDetail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-[10px]" />
                ))}
              </div>
              <Skeleton className="h-64 rounded-[12px]" />
              <Skeleton className="h-64 rounded-[12px]" />
            </div>
          ) : (
            <>
              <div>
                <h3 className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-[0.05em] mb-3">
                  Conversion &amp; Performance Metrics
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    {
                      label: 'Contactability',
                      value: assigneeDetail.performance_metrics.contactability_rate,
                      tip: 'Assigned Leads - Call Not Picked / Assigned Leads * 100',
                      color: 'var(--accent-primary)',
                    },
                    {
                      label: 'Pres. Completion',
                      value: assigneeDetail.performance_metrics.presentation_completion_rate,
                      tip: 'Presentation Done / (Presentation Scheduled + Presentation Done) * 100',
                      color: 'var(--success)',
                    },
                    {
                      label: 'Fee Pending Rate',
                      value: assigneeDetail.performance_metrics.fee_pending_rate,
                      tip: 'Fee Pending / (Presentation Done + Fee Pending) * 100',
                      color: 'var(--warning)',
                    },
                    {
                      label: 'Conversion Rate',
                      value: assigneeDetail.performance_metrics.conversion_rate,
                      tip: 'Presentation Done / Total Assigned Leads * 100',
                      color: '#2DD4BF',
                    },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="tc-card p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[var(--text-secondary)] text-[11.5px]">
                        <span>{m.label}</span>
                        <span title={m.tip} className="cursor-help">
                          <Info className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        </span>
                      </div>
                      <span
                        className="text-[22px] font-semibold font-mono tabular-nums block leading-none"
                        style={{ color: m.color }}
                      >
                        {m.value.toFixed(1)}%
                      </span>
                      <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, m.value))}%`,
                            backgroundColor: m.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <AssigneeStatusChart
                data={assigneeDetail.status_distribution}
                totalLeads={assigneeDetail.total_leads}
                onStatusClick={(status) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    currentStatus: status,
                    title: `${assigneeDetail.assignee_name} · ${status}`,
                  })
                }
              />

              <AssigneeStatusMatrix
                matrix={assigneeDetail.cohort_matrix}
                onCellClick={({ cohortDate, currentStatus }) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    cohortDate,
                    currentStatus,
                    title: `${assigneeDetail.assignee_name} ${
                      cohortDate ? `· Created ${cohortDate}` : ''
                    } ${currentStatus ? `· Status: ${currentStatus}` : ''}`,
                  })
                }
              />

              <AssigneeCohortChart
                data={assigneeDetail.created_on_distribution}
                onDateClick={(date) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    cohortDate: date,
                    title: `${assigneeDetail.assignee_name} · Created on ${date}`,
                  })
                }
              />

              <AssigneeTransitionChart
                transitions={assigneeDetail.transitions}
                onTransitionClick={(fromStatus, toStatus) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    transitionFrom: fromStatus,
                    transitionTo: toStatus,
                    title: `${assigneeDetail.assignee_name} · Transition: ${fromStatus} → ${toStatus}`,
                  })
                }
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
