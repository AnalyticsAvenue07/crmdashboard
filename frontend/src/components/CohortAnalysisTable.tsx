import React from 'react';
import { Layers, Calendar } from 'lucide-react';
import { CohortAnalysisResponse } from '../types/dashboard';
import { TOKENS, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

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
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Card Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151D]">
        <div>
          <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
            <Layers className="h-3.5 w-3.5 text-[#5B8DEF]" />
            Created-On Cohort Progression Analysis
          </h2>
          <p className="text-[11px] text-[#8A8F9C] mt-0.5">
            Current status distribution categorized by the original lead creation date in IST. Click any cohort to view leads.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
            Cohort Total: <span className="font-mono font-semibold text-[#E8EAED]">{cohorts.total_cohort_leads} Leads</span>
          </span>
          <ExportButton
            reportType="cohorts"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            label="Export ▾"
            buttonSize="sm"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] border-separate border-spacing-0">
          {/* Uniform Muted Table Headers — Right-Aligned for Numerics */}
          <thead className="bg-[#1A1E29] text-[#8A8F9C] uppercase tracking-[0.04em] text-[11px] border-b border-[#242938] font-semibold sticky top-0 z-20">
            <tr>
              {/* Frozen Left Column: Created Date */}
              <th className="py-2.5 px-4 min-w-[130px] sticky left-0 bg-[#1A1E29] z-30 border-r border-b border-[#242938] shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                Created Date
              </th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">New Leads</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Fresh</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Scheduled</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Done</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">No Pick</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Callback</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Fee Pend.</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Prospect</th>
              <th className="py-2.5 px-3 text-right border-b border-[#242938]">Not Int.</th>
              <th className="py-2.5 px-4 text-right border-b border-[#242938]">Conv. %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#242938]/60 font-mono text-[13px]">
            {cohorts.cohorts.map((c) => (
              <tr
                key={c.created_date}
                onClick={() => onCohortClick(c.created_date)}
                className="hover:bg-[#1A1E29]/60 transition cursor-pointer group"
              >
                {/* Frozen Created Date Cell */}
                <td className="py-2 px-4 font-mono font-medium text-[#E8EAED] sticky left-0 z-10 border-r border-[#242938] shadow-[2px_0_6px_rgba(0,0,0,0.25)] bg-[#12151D] group-hover:bg-[#161A24] transition-colors">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3 w-3 text-[#8A8F9C]" />
                    <span>{c.created_date}</span>
                  </div>
                </td>

                {/* Right-aligned Tabular Numeric Cells */}
                <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#E8EAED] bg-[#1A1E29]/30">
                  {c.new_leads > 0 ? c.new_leads : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.fresh_leads > 0 ? c.fresh_leads : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.presentation_scheduled > 0 ? c.presentation_scheduled : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#3DD68C] font-semibold">
                  {c.presentation_done > 0 ? c.presentation_done : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.call_not_picked > 0 ? c.call_not_picked : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.call_back_later > 0 ? c.call_back_later : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.fee_pending > 0 ? c.fee_pending : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#8A8F9C] group-hover:text-[#E8EAED]">
                  {c.future_prospect > 0 ? c.future_prospect : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-[#565B68] group-hover:text-[#8A8F9C]">
                  {c.not_interested > 0 ? c.not_interested : <span className="text-[#565B68] select-none">—</span>}
                </td>
                <td className="py-2 px-4 text-right tabular-nums text-[#3DD68C] font-semibold bg-[#3DD68C]/5">
                  {c.conversion_rate > 0 ? `${c.conversion_rate.toFixed(1)}%` : <span className="text-[#565B68] select-none">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
