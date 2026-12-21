import React from 'react';
import { X, User, ShieldCheck, Clock, Layers, ArrowUpRight, Info } from 'lucide-react';
import { AssigneeDetailResponse } from '../types/dashboard';
import { AssigneeStatusChart } from './AssigneeStatusChart';
import { AssigneeCohortChart } from './AssigneeCohortChart';
import { AssigneeStatusMatrix } from './AssigneeStatusMatrix';
import { AssigneeTransitionChart } from './AssigneeTransitionChart';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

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
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over Drawer */}
      <div className="relative z-10 w-full max-w-5xl bg-[#0B0E14] border-l border-[#242938] shadow-2xl flex flex-col h-full overflow-y-auto">
        {/* Header (Section 12, 42) */}
        <div className="sticky top-0 z-20 bg-[#0B0E14]/95 backdrop-blur-md border-b border-[#242938] p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-mono tracking-wider font-bold text-[#5B8DEF]">
                  Assignee Performance Detail
                </span>
                <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                  <ShieldCheck className="h-3 w-3 inline mr-1" />
                  Live Verified
                </span>
              </div>
              <h2 className="text-xl font-bold text-[#E8EAED] tracking-tight">
                {isLoading ? 'Loading Assignee...' : assigneeDetail?.assignee_name}
              </h2>
              {assigneeDetail?.telecrm_assignee_id && (
                <p className="text-xs font-mono text-[#8A8F9C]">
                  TeleCRM ID: {assigneeDetail.telecrm_assignee_id}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {assigneeDetail && (
                <>
                  <ExportButton
                    reportType="assignees"
                    campaignId={campaignId}
                    assigneeId={assigneeDetail.assignee_id}
                    startDate={startDate}
                    endDate={endDate}
                    label="Export Report ▾"
                    buttonSize="sm"
                  />
                  <button
                    onClick={() =>
                      onDrilldown({
                        assignee: assigneeDetail.assignee_id,
                        title: `All ${assigneeDetail.total_leads} leads for ${assigneeDetail.assignee_name}`,
                      })
                    }
                    className="px-3 py-1.5 rounded-[4px] bg-[#5B8DEF] hover:bg-[#4C7FE5] text-[#0B0E14] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <span>View All Leads ({assigneeDetail.total_leads})</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                onClick={onClose}
                className="p-1.5 rounded-[4px] bg-[#12151D] hover:bg-[#1A1E29] text-[#8A8F9C] hover:text-[#E8EAED] border border-[#242938] transition cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Quick Header Stats (Section 12, 42) */}
          {assigneeDetail && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-[#242938]/60 font-mono text-xs">
              <div className="bg-[#12151D] border border-[#242938] rounded-[4px] p-2.5">
                <span className="text-[10px] text-[#8A8F9C] uppercase block font-sans font-semibold">
                  Assigned Leads
                </span>
                <span className="text-lg font-bold text-[#E8EAED]">
                  {assigneeDetail.total_leads}
                </span>
              </div>

              <div className="bg-[#12151D] border border-[#242938] rounded-[4px] p-2.5">
                <span className="text-[10px] text-[#8A8F9C] uppercase block font-sans font-semibold">
                  Campaign Share
                </span>
                <span className="text-lg font-bold text-[#5B8DEF]">
                  {assigneeDetail.percentage_of_campaign.toFixed(1)}%
                </span>
              </div>

              <div className="bg-[#12151D] border border-[#242938] rounded-[4px] p-2.5 sm:col-span-2">
                <span className="text-[10px] text-[#8A8F9C] uppercase block font-sans font-semibold">
                  Data As Of (IST)
                </span>
                <span className="text-xs font-medium text-[#E8EAED] flex items-center gap-1 mt-1">
                  <Clock className="h-3.5 w-3.5 text-[#5B8DEF]" />
                  {assigneeDetail.data_as_of}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 flex-1">
          {isLoading || !assigneeDetail ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#8A8F9C] font-mono text-xs space-y-2">
              <div className="h-6 w-6 rounded-full border-2 border-[#5B8DEF] border-t-transparent animate-spin" />
              <span>Fetching verified assignee metrics...</span>
            </div>
          ) : (
            <>
              {/* Performance Metrics Cards (Section 24, 25, 43) */}
              <div>
                <h3 className="text-xs font-semibold text-[#8A8F9C] uppercase tracking-wider font-mono mb-3">
                  Conversion & Performance Metrics
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3">
                    <div className="flex items-center justify-between text-[#8A8F9C] text-[11px] mb-1">
                      <span>Contactability</span>
                      <span title="Assigned Leads - Call Not Picked / Assigned Leads * 100">
                        <Info className="h-3 w-3" />
                      </span>
                    </div>
                    <span className="text-xl font-bold font-mono text-[#E8EAED]">
                      {assigneeDetail.performance_metrics.contactability_rate.toFixed(1)}%
                    </span>
                  </div>

                  <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3">
                    <div className="flex items-center justify-between text-[#8A8F9C] text-[11px] mb-1">
                      <span>Pres. Completion</span>
                      <span title="Presentation Done / (Presentation Scheduled + Presentation Done) * 100">
                        <Info className="h-3 w-3" />
                      </span>
                    </div>
                    <span className="text-xl font-bold font-mono text-[#3DD68C]">
                      {assigneeDetail.performance_metrics.presentation_completion_rate.toFixed(1)}%
                    </span>
                  </div>

                  <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3">
                    <div className="flex items-center justify-between text-[#8A8F9C] text-[11px] mb-1">
                      <span>Fee Pending Rate</span>
                      <span title="Fee Pending / (Presentation Done + Fee Pending) * 100">
                        <Info className="h-3 w-3" />
                      </span>
                    </div>
                    <span className="text-xl font-bold font-mono text-[#5B8DEF]">
                      {assigneeDetail.performance_metrics.fee_pending_rate.toFixed(1)}%
                    </span>
                  </div>

                  <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-3">
                    <div className="flex items-center justify-between text-[#8A8F9C] text-[11px] mb-1">
                      <span>Conversion Rate</span>
                      <span title="Presentation Done / Total Assigned Leads * 100">
                        <Info className="h-3 w-3" />
                      </span>
                    </div>
                    <span className="text-xl font-bold font-mono text-[#E8EAED]">
                      {assigneeDetail.performance_metrics.conversion_rate.toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Status Distribution Donut + Horizontal Bars (Sections 13, 14, 15) */}
              <AssigneeStatusChart
                data={assigneeDetail.status_distribution}
                totalLeads={assigneeDetail.total_leads}
                onStatusClick={(status) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    currentStatus: status,
                    title: `${assigneeDetail.assignee_name} • ${status}`,
                  })
                }
              />

              {/* Created-On Cohort Matrix (Sections 17, 18) */}
              <AssigneeStatusMatrix
                matrix={assigneeDetail.cohort_matrix}
                onCellClick={({ cohortDate, currentStatus, count }) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    cohortDate,
                    currentStatus,
                    title: `${assigneeDetail.assignee_name} ${
                      cohortDate ? `• Created ${cohortDate}` : ''
                    } ${currentStatus ? `• Status: ${currentStatus}` : ''}`,
                  })
                }
              />

              {/* Created-On Distribution Trend (Section 16, 28) */}
              <AssigneeCohortChart
                data={assigneeDetail.created_on_distribution}
                onDateClick={(date) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    cohortDate: date,
                    title: `${assigneeDetail.assignee_name} • Created on ${date}`,
                  })
                }
              />

              {/* Status Transitions History (Section 27) */}
              <AssigneeTransitionChart
                transitions={assigneeDetail.transitions}
                onTransitionClick={(fromStatus, toStatus) =>
                  onDrilldown({
                    assignee: assigneeDetail.assignee_id,
                    transitionFrom: fromStatus,
                    transitionTo: toStatus,
                    title: `${assigneeDetail.assignee_name} • Transition: ${fromStatus} → ${toStatus}`,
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
