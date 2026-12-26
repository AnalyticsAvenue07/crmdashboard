import React from 'react';
import { Layers, Calendar } from 'lucide-react';
import { CohortAnalysisResponse } from '../types/dashboard';
import { getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';
import { SectionHeader } from './ui/Primitives';

interface CohortAnalysisTableProps {
  cohorts?: CohortAnalysisResponse;
  onCohortClick: (cohortDate: string) => void;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
}

export const CohortAnalysisTable: React.FC<CohortAnalysisTableProps> = ({
  cohorts,
  onCohortClick,
  campaignId,
  startDate,
  endDate,
}) => {
  if (!cohorts || !cohorts.cohorts.length) return null;

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<Layers className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Created-On Cohort Progression Analysis"
        description="Current status distribution categorized by the original lead creation date in IST. Click any cohort to view leads."
        actions={
          <>
            <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
              Total:{' '}
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {cohorts.total_cohort_leads} Leads
              </span>
            </span>
            <ExportButton
              reportType="cohorts"
              campaignId={campaignId}
              startDate={startDate}
              endDate={endDate}
              label="Export"
              buttonSize="sm"
            />
          </>
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12.5px] border-separate border-spacing-0">
          <thead className="bg-[#121A2C] text-[var(--text-muted)] uppercase tracking-[0.04em] text-[10.5px] font-semibold sticky top-0 z-20">
            <tr>
              <th className="py-3 px-4 min-w-[140px] sticky left-0 bg-[#121A2C] z-30 border-r border-b border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)]">
                Created Date
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                New Leads
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Fresh
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Scheduled
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Done
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                No Pick
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Callback
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Fee Pend.
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Prospect
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Not Int.
              </th>
              <th className="py-3 px-4 text-right border-b border-[var(--border-default)] whitespace-nowrap">
                Conv. %
              </th>
            </tr>
          </thead>
          <tbody className="font-mono text-[12.5px]">
            {cohorts.cohorts.map((c) => (
              <tr
                key={c.created_date}
                onClick={() => onCohortClick(c.created_date)}
                className="transition-colors cursor-pointer group hover:bg-[#161F33]/65"
              >
                <td className="py-2.5 px-4 font-mono font-medium text-[var(--text-primary)] sticky left-0 z-10 border-r border-b border-[var(--border-subtle)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.35)] bg-[#0F1523] group-hover:bg-[#161F33] transition-colors whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] transition-colors" />
                    <span>{c.created_date}</span>
                  </div>
                </td>

                <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[var(--text-primary)] bg-[var(--bg-secondary)]/30 border-b border-[var(--border-subtle)]">
                  {c.new_leads > 0 ? (
                    c.new_leads
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] border-b border-[var(--border-subtle)]">
                  {c.fresh_leads > 0 ? (
                    c.fresh_leads
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] border-b border-[var(--border-subtle)]">
                  {c.presentation_scheduled > 0 ? (
                    c.presentation_scheduled
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--success)] font-semibold border-b border-[var(--border-subtle)]">
                  {c.presentation_done > 0 ? (
                    c.presentation_done
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] border-b border-[var(--border-subtle)]">
                  {c.call_not_picked > 0 ? (
                    c.call_not_picked
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] border-b border-[var(--border-subtle)]">
                  {c.call_back_later > 0 ? (
                    c.call_back_later
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--warning)] font-medium border-b border-[var(--border-subtle)]">
                  {c.fee_pending > 0 ? (
                    c.fee_pending
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] border-b border-[var(--border-subtle)]">
                  {c.future_prospect > 0 ? (
                    c.future_prospect
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                  {c.not_interested > 0 ? (
                    c.not_interested
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
                <td className="py-2.5 px-4 text-right tabular-nums text-[var(--success)] font-semibold bg-[var(--success-bg)]/50 border-b border-[var(--border-subtle)]">
                  {c.conversion_rate > 0 ? (
                    `${c.conversion_rate.toFixed(1)}%`
                  ) : (
                    <span className="text-[var(--text-disabled)] select-none">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
