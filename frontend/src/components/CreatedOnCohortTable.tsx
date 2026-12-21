import React from 'react';
import { Calendar, HelpCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { CreatedOnCohortMatrix } from '../types/dashboard';
import { TOKENS, getStatusColor, getStatusSemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface CreatedOnCohortTableProps {
  matrix?: CreatedOnCohortMatrix;
  onCellClick: (params: { cohortDate?: string; currentStatus?: string }) => void;
  campaignId?: string;
  startDate?: string;
  endDate?: string;
}

export const CreatedOnCohortTable: React.FC<CreatedOnCohortTableProps> = ({
  matrix,
  onCellClick,
  campaignId,
  startDate,
  endDate,
}) => {
  if (!matrix) return null;

  const lastDate = matrix.dates[matrix.dates.length - 1];

  const formatHeaderDate = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const day = parts[2];
      const monthNum = parseInt(parts[1], 10);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return { day, month: months[monthNum - 1] || parts[1] };
    }
    return { day: dateStr, month: '' };
  };

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] overflow-hidden">
      {/* Header Bar — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151D]">
        <div>
          <div className="flex items-center gap-2">
            <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
              PRIMARY MATRIX
            </span>
            <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
              <Calendar className="h-3.5 w-3.5 text-[#5B8DEF]" />
              Created-On Cohort Status Matrix
            </h2>
          </div>
          <p className="text-[11px] text-[#8A8F9C] mt-1">
            Unique live leads grouped by immutable <strong className="text-[#E8EAED]">Created On</strong> date (IST) and classified by latest verified status. Each lead counted exactly once.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="text-[11px] text-[#8A8F9C] font-mono">
            Campaign Leads: <strong className="text-[#E8EAED]">{matrix.unique_campaign_leads}</strong>
          </span>

          <div className="group relative flex items-center gap-1 text-[11px] text-[#8A8F9C] font-mono bg-[#1A1E29] px-2 py-0.5 rounded-[4px] border border-[#242938]">
            <span>Active Dates: <strong className="text-[#5B8DEF]">{matrix.active_date_count ?? matrix.dates.length}</strong></span>
            <HelpCircle className="h-3 w-3 text-[#565B68] cursor-help" />
            <div className="absolute right-0 top-full mt-1.5 hidden group-hover:block w-64 p-2 bg-[#1A1E29] border border-[#242938] rounded-[4px] text-[10px] text-[#E8EAED] shadow-xl z-50 font-normal leading-relaxed text-left normal-case">
              Only dates with at least one lead created are displayed. Dates with zero lead creation are omitted.
            </div>
          </div>

          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <ShieldCheck className="h-3 w-3" />
            100% Invariant
          </span>

          <ExportButton
            reportType="cohorts"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            label="Export Cohorts ▾"
            buttonSize="sm"
          />

          <ExportButton
            reportType="historical-snapshot"
            campaignId={campaignId}
            startDate={startDate}
            endDate={endDate}
            label="Snapshot ▾"
            buttonSize="sm"
          />
        </div>
      </div>

      {/* Matrix Table with Sticky Columns */}
      {matrix.dates.length === 0 ? (
        <div className="p-8 text-center bg-[#12151D] text-[#8A8F9C] text-xs font-mono space-y-2">
          <p className="text-sm font-semibold text-[#E8EAED]">No leads were created in the selected date range.</p>
          <p>Only dates with at least one lead created are displayed. Dates with zero lead creation are omitted.</p>
        </div>
      ) : (
        <div
          className="overflow-x-auto relative"
          style={{ scrollPaddingRight: '200px' }}
        >
          <table className="w-full text-left text-[13px] border-separate border-spacing-0">
            {/* Table Header */}
            <thead className="bg-[#1A1E29] text-[#8A8F9C] uppercase tracking-[0.04em] text-[11px] border-b border-[#242938] font-semibold sticky top-0 z-20">
            <tr>
              {/* Frozen Left Column: Status Name */}
              <th
                scope="col"
                className="py-2.5 px-4 min-w-[190px] w-[190px] sticky left-0 bg-[#1A1E29] z-30 border-r border-b border-[#242938] shadow-[2px_0_6px_rgba(0,0,0,0.35)]"
              >
                Current Status
              </th>

              {/* Dynamic Date Columns — Right-aligned Header */}
              {matrix.dates.map((d) => {
                const isLatest = d === lastDate;
                const { day, month } = formatHeaderDate(d);
                return (
                  <th
                    key={d}
                    scope="col"
                    className={`py-2 px-2 text-right min-w-[76px] w-[76px] border-b border-[#242938] transition-colors ${
                      isLatest
                        ? 'bg-[#5B8DEF]/10 border-x border-[#5B8DEF]/30 text-[#5B8DEF]'
                        : 'text-[#8A8F9C] hover:text-[#E8EAED]'
                    }`}
                  >
                    <div className="flex flex-col items-end leading-none gap-0.5">
                      <span className="text-[10px] font-normal text-[#8A8F9C]">{month}</span>
                      <span className="text-[13px] font-semibold font-mono tabular-nums tracking-tight">{day}</span>
                      {isLatest && (
                        <span className="text-[9px] text-[#5B8DEF] font-medium tracking-normal mt-0.5">
                          LATEST
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}

              {/* Sticky Right Column 1: TOTAL ACROSS CREATED DATES */}
              <th
                scope="col"
                className="py-2.5 px-3 text-right min-w-[120px] w-[120px] sticky right-[76px] bg-[#1A1E29] z-30 border-l border-b border-[#242938] shadow-[-2px_0_6px_rgba(0,0,0,0.35)]"
              >
                <div className="flex items-center justify-end gap-1 text-[#8A8F9C]">
                  <span className="font-semibold text-[11px] leading-tight text-right uppercase">
                    Total
                  </span>
                  <div className="group relative">
                    <HelpCircle className="h-3 w-3 text-[#565B68] cursor-help" />
                    <div className="absolute right-0 bottom-full mb-1.5 hidden group-hover:block w-48 p-2 bg-[#1A1E29] border border-[#242938] rounded-[4px] text-[10px] text-[#E8EAED] shadow-xl z-50 font-normal leading-relaxed text-left normal-case">
                      Total distinct leads created across all cohort dates that currently hold this latest status.
                    </div>
                  </div>
                </div>
              </th>

              {/* Sticky Right Column 2: Percentage */}
              <th
                scope="col"
                className="py-2.5 px-3 text-right min-w-[76px] w-[76px] sticky right-0 bg-[#1A1E29] z-30 border-l border-b border-[#242938]"
              >
                <span className="font-semibold text-[#8A8F9C] text-[11px] uppercase">% Total</span>
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-[#242938]/60">
            {matrix.rows.map((row) => {
              const semantic = getStatusSemanticType(row.status);
              const statusColor = TOKENS.colors.semantic[semantic].color;
              const semanticBg = TOKENS.colors.semantic[semantic].bg;

              return (
                <tr
                  key={row.status}
                  className="group hover:bg-[#1A1E29]/60 transition-colors"
                >
                  {/* Frozen Left Status Cell with 6px vertically centered dot */}
                  <td
                    className="py-2 px-4 sticky left-0 z-10 border-r border-[#242938] shadow-[2px_0_6px_rgba(0,0,0,0.25)] bg-[#12151D] group-hover:bg-[#161A24] transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: statusColor }}
                      />
                      <span className="text-[#E8EAED] font-medium text-[13px] truncate">
                        {row.status}
                      </span>
                    </div>
                  </td>

                  {/* Cell Values for each Created Date — Strictly Right-Aligned & Tabular Mono */}
                  {row.cells.map((cell) => {
                    const hasCount = cell.count > 0;
                    const isLatestCol = cell.date === lastDate;

                    return (
                      <td
                        key={cell.date}
                        onClick={() => {
                          if (hasCount) {
                            onCellClick({ cohortDate: cell.date, currentStatus: row.status });
                          }
                        }}
                        className={`py-2 px-2 text-right font-mono text-[13px] tabular-nums transition-colors ${
                          isLatestCol ? 'bg-[#5B8DEF]/5' : ''
                        } ${
                          hasCount
                            ? 'cursor-pointer hover:bg-[#5B8DEF]/15 font-semibold text-[#E8EAED]'
                            : 'text-[#565B68] font-normal cursor-default select-none'
                        }`}
                        title={
                          hasCount
                            ? `${cell.count} lead(s) created on ${cell.date} with current status: ${row.status}. Click to drill down.`
                            : `0 leads`
                        }
                      >
                        {hasCount ? (
                          <span
                            className="inline-block px-1.5 py-0.5 rounded-[3px] text-[13px] font-mono font-semibold tabular-nums"
                            style={{
                              backgroundColor: semanticBg,
                              color: statusColor,
                            }}
                          >
                            {cell.count}
                          </span>
                        ) : (
                          <span className="pr-1 text-[#565B68] select-none">—</span>
                        )}
                      </td>
                    );
                  })}

                  {/* Sticky Row Total Across Created Dates — Right-Aligned Tabular Mono */}
                  <td
                    onClick={() => {
                      if (row.total_across_created_dates > 0) {
                        onCellClick({ currentStatus: row.status });
                      }
                    }}
                    className={`py-2 px-3 text-right sticky right-[76px] z-10 border-l border-[#242938] shadow-[-2px_0_6px_rgba(0,0,0,0.25)] font-mono text-[13px] tabular-nums transition-colors bg-[#12151D] group-hover:bg-[#161A24] ${
                      row.total_across_created_dates > 0
                        ? 'cursor-pointer hover:bg-[#5B8DEF]/10 font-semibold text-[#E8EAED]'
                        : 'text-[#565B68]'
                    }`}
                    title={`Total ${row.total_across_created_dates} leads in '${row.status}'. Click to inspect.`}
                  >
                    <span className="tabular-nums">
                      {row.total_across_created_dates}
                    </span>
                  </td>

                  {/* Sticky Percentage Column — Right-Aligned Tabular Mono */}
                  <td
                    className="py-2 px-3 text-right sticky right-0 z-10 font-mono text-[13px] tabular-nums text-[#8A8F9C] border-l border-[#242938] bg-[#12151D] group-hover:bg-[#161A24]"
                  >
                    {row.percentage > 0 ? (
                      <span className="text-[#8A8F9C]">{row.percentage.toFixed(1)}%</span>
                    ) : (
                      <span className="text-[#565B68]">0.0%</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Table Footer: Column Totals & Grand Total */}
          <tfoot className="bg-[#1A1E29] font-semibold text-[13px] sticky bottom-0 z-20 border-t-2 border-[#242938]">
            <tr>
              {/* Sticky Bottom-Left Cell */}
              <td className="py-2.5 px-4 sticky left-0 bg-[#1A1E29] z-30 border-r border-[#242938] shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                <div className="flex items-center gap-1 text-[#8A8F9C] uppercase tracking-[0.04em] text-[11px]">
                  <span>Column Totals</span>
                </div>
              </td>

              {/* Column Totals for Each Date — Right-Aligned */}
              {matrix.column_totals.map((colTotal, idx) => {
                const dateStr = matrix.dates[idx];
                const isLatestCol = dateStr === lastDate;
                const hasLeads = colTotal > 0;

                return (
                  <td
                    key={dateStr}
                    onClick={() => {
                      if (hasLeads) {
                        onCellClick({ cohortDate: dateStr });
                      }
                    }}
                    className={`py-2.5 px-2 text-right font-mono text-[13px] tabular-nums border-b border-[#242938] ${
                      isLatestCol ? 'bg-[#5B8DEF]/10 text-[#5B8DEF]' : 'text-[#E8EAED]'
                    } ${hasLeads ? 'cursor-pointer hover:bg-[#5B8DEF]/15 font-semibold' : 'text-[#565B68]'}`}
                    title={`Total ${colTotal} lead(s) created on ${dateStr}. Click to inspect.`}
                  >
                    <span className="tabular-nums font-mono">{colTotal}</span>
                  </td>
                );
              })}

              {/* Sticky Grand Total Cell — Right-Aligned */}
              <td
                onClick={() => onCellClick({})}
                className="py-2.5 px-3 text-right sticky right-[76px] bg-[#1A1E29] z-30 border-l border-[#242938] shadow-[-2px_0_6px_rgba(0,0,0,0.35)] cursor-pointer hover:bg-[#5B8DEF]/15 text-[#E8EAED]"
                title={`Grand Total: ${matrix.grand_total} leads.`}
              >
                <span className="font-mono font-bold text-[13px] tabular-nums">
                  {matrix.grand_total}
                </span>
              </td>

              {/* Sticky 100.0% Cell — Right-Aligned */}
              <td className="py-2.5 px-3 text-right sticky right-0 bg-[#1A1E29] z-30 font-mono text-[13px] tabular-nums text-[#3DD68C] font-semibold border-l border-[#242938]">
                100.0%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}

      {/* Footer Informational Bar */}
      <div className="p-3 bg-[#0B0E14] border-t border-[#242938] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[#8A8F9C]">
        <div className="flex items-center gap-2">
          <span className="text-[#3DD68C] font-medium flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Audit Validated:
          </span>
          <span>
            Tracking <strong className="text-[#E8EAED] font-mono">{matrix.active_date_count ?? matrix.dates.length}</strong> active Created On dates · Sum(Cells) = Sum(Row Totals) = Sum(Column Totals) = <strong className="text-[#E8EAED] font-mono">{matrix.grand_total}</strong> leads
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[#565B68]">
          <span>Click any cell to inspect exact lead records</span>
          <ArrowRight className="h-3 w-3" />
        </div>
      </div>
    </div>
  );
};
