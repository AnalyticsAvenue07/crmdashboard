import React from 'react';
import { Calendar, HelpCircle, ShieldCheck, Leaf, ArrowRight } from 'lucide-react';
import { OrganicCohortMatrix } from '../types/dashboard';
import { TOKENS, getStatusColor, getStatusSemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface OrganicCohortMatrixTableProps {
  matrix?: OrganicCohortMatrix;
  onCellClick: (params: { cohortDate?: string; currentStatus?: string }) => void;
  startDate?: string;
  endDate?: string;
}

export const OrganicCohortMatrixTable: React.FC<OrganicCohortMatrixTableProps> = ({
  matrix,
  onCellClick,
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
      {/* Header Bar */}
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12151D]">
        <div>
          <div className="flex items-center gap-2">
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              <Leaf className="h-3 w-3" />
              ORGANIC SCOPE
            </span>
            <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
              <Calendar className="h-3.5 w-3.5 text-[#3DD68C]" />
              ORGANIC CREATED-ON COHORT STATUS MATRIX
            </h2>
          </div>
          <p className="text-[11px] text-[#8A8F9C] mt-1">
            Organic leads grouped by immutable <strong className="text-[#E8EAED]">Created On</strong> date (IST) and classified by current TeleCRM status. Each Organic Lead appears in exactly one cell.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="text-[11px] text-[#8A8F9C] font-mono">
            Organic Leads: <strong className="text-[#E8EAED]">{matrix.unique_organic_leads}</strong>
          </span>

          <div className="group relative flex items-center gap-1 text-[11px] text-[#8A8F9C] font-mono bg-[#1A1E29] px-2 py-0.5 rounded-[4px] border border-[#242938]">
            <span>Active Dates: <strong className="text-[#3DD68C]">{matrix.active_date_count ?? matrix.dates.length}</strong></span>
            <HelpCircle className="h-3 w-3 text-[#565B68] cursor-help" />
            <div className="absolute right-0 top-full mt-1.5 hidden group-hover:block w-64 p-2 bg-[#1A1E29] border border-[#242938] rounded-[4px] text-[10px] text-[#E8EAED] shadow-xl z-50 font-normal leading-relaxed text-left normal-case">
              Only dates with at least one Organic Lead created are displayed. Dates with zero lead creation are omitted.
            </div>
          </div>

          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <ShieldCheck className="h-3 w-3" />
            100% Invariant
          </span>

          <ExportButton
            reportType="organic-cohorts"
            startDate={startDate}
            endDate={endDate}
            label="Export Cohorts ▾"
            buttonSize="sm"
          />
        </div>
      </div>

      {/* Responsive Matrix Table Container */}
      {matrix.dates.length === 0 ? (
        <div className="p-8 text-center bg-[#12151D] text-[#8A8F9C] text-xs font-mono space-y-2">
          <p className="text-sm font-semibold text-[#E8EAED]">No leads were created in the selected date range.</p>
          <p>Only dates with at least one Organic Lead created are displayed. Dates with zero lead creation are omitted.</p>
        </div>
      ) : (
        <div className="overflow-x-auto relative">
          <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#242938] bg-[#1A1E29]/80 text-[#8A8F9C] font-mono">
              {/* Sticky Column 1: Status */}
              <th className="sticky left-0 z-30 bg-[#1A1E29] text-left py-2.5 px-3 font-semibold text-[11px] text-[#E8EAED] uppercase tracking-[0.02em] border-r border-[#242938] min-w-[190px] shadow-[2px_0_4px_rgba(0,0,0,0.3)]">
                Status
              </th>

              {/* Dynamic Created-On Date Columns */}
              {matrix.dates.map((dateStr, idx) => {
                const isToday = dateStr === lastDate;
                const { day, month } = formatHeaderDate(dateStr);

                return (
                  <th
                    key={dateStr}
                    className={`py-2 px-2 text-center font-normal min-w-[58px] transition-colors border-r border-[#242938]/40 ${
                      isToday ? 'bg-[#3DD68C]/10 text-[#3DD68C] font-semibold' : 'hover:bg-[#202533]'
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <span className="text-[10px] text-[#8A8F9C] font-mono">{month}</span>
                      <span className={`text-[12px] font-bold font-mono ${isToday ? 'text-[#3DD68C]' : 'text-[#E8EAED]'}`}>
                        {day}
                      </span>
                      {isToday && (
                        <span className="text-[8px] font-bold text-[#3DD68C] tracking-wider uppercase">
                          Latest
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}

              {/* Sticky Column 2: Total */}
              <th className="sticky right-[64px] z-30 bg-[#1A1E29] text-right py-2.5 px-3 font-bold text-[11px] text-[#E8EAED] uppercase tracking-[0.02em] border-l border-[#242938] min-w-[70px] shadow-[-2px_0_4px_rgba(0,0,0,0.3)]">
                <div className="flex items-center justify-end gap-1" title="Number of unique Organic Leads currently in this status across the displayed Created On cohorts.">
                  <span>TOTAL</span>
                  <HelpCircle className="h-3 w-3 text-[#8A8F9C]" />
                </div>
              </th>

              {/* Sticky Column 3: % */}
              <th className="sticky right-0 z-30 bg-[#1A1E29] text-right py-2.5 px-3 font-bold text-[11px] text-[#8A8F9C] uppercase tracking-[0.02em] min-w-[64px]">
                %
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#242938]/40 font-mono text-[11px]">
            {matrix.rows.map((row) => {
              const statusColor = getStatusColor(row.status);
              const semantic = getStatusSemanticType(row.status);

              return (
                <tr key={row.status} className="hover:bg-[#1A1E29]/50 transition-colors group">
                  {/* Sticky Status Name */}
                  <td className="sticky left-0 z-20 bg-[#12151D] group-hover:bg-[#1A1E29] py-2 px-3 border-r border-[#242938] font-sans font-medium text-[#E8EAED] min-w-[190px] shadow-[2px_0_4px_rgba(0,0,0,0.3)] transition-colors">
                    <button
                      onClick={() => onCellClick({ currentStatus: row.status })}
                      className="flex items-center gap-2 hover:text-[#3DD68C] transition text-left cursor-pointer w-full"
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: statusColor }}
                      />
                      <span className="truncate">{row.status}</span>
                    </button>
                  </td>

                  {/* Daily Matrix Cells */}
                  {row.cells.map((cell) => {
                    const isToday = cell.date === lastDate;
                    const count = cell.count;

                    return (
                      <td
                        key={cell.date}
                        onClick={() => count > 0 && onCellClick({ cohortDate: cell.date, currentStatus: row.status })}
                        className={`py-2 px-2 text-center tabular-nums transition-colors border-r border-[#242938]/20 ${
                          count > 0
                            ? 'font-semibold text-[#E8EAED] hover:bg-[#3DD68C]/20 hover:text-[#3DD68C] cursor-pointer'
                            : 'text-[#565B68] select-none'
                        } ${isToday ? 'bg-[#3DD68C]/5' : ''}`}
                      >
                        {count > 0 ? count : '—'}
                      </td>
                    );
                  })}

                  {/* Sticky Row Total */}
                  <td
                    onClick={() => row.total > 0 && onCellClick({ currentStatus: row.status })}
                    className={`sticky right-[64px] z-20 bg-[#12151D] group-hover:bg-[#1A1E29] py-2 px-3 text-right font-bold tabular-nums border-l border-[#242938] min-w-[70px] shadow-[-2px_0_4px_rgba(0,0,0,0.3)] transition-colors ${
                      row.total > 0
                        ? 'text-[#E8EAED] hover:text-[#3DD68C] cursor-pointer'
                        : 'text-[#565B68]'
                    }`}
                  >
                    {row.total}
                  </td>

                  {/* Sticky Row % */}
                  <td className="sticky right-0 z-20 bg-[#12151D] group-hover:bg-[#1A1E29] py-2 px-3 text-right text-[#8A8F9C] tabular-nums min-w-[64px] transition-colors">
                    {row.percentage}%
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Footer: Column Totals & Grand Total */}
          <tfoot>
            <tr className="border-t-2 border-[#242938] bg-[#1A1E29] font-mono text-[11px] font-bold">
              {/* Sticky Status Footer Label */}
              <td className="sticky left-0 z-30 bg-[#1A1E29] py-2.5 px-3 text-left uppercase text-[#E8EAED] border-r border-[#242938] min-w-[190px] shadow-[2px_0_4px_rgba(0,0,0,0.3)]">
                Cohort Total
              </td>

              {/* Column Totals */}
              {matrix.column_totals.map((colTotal, idx) => {
                const dateStr = matrix.dates[idx];
                const isToday = dateStr === lastDate;

                return (
                  <td
                    key={dateStr}
                    onClick={() => colTotal > 0 && onCellClick({ cohortDate: dateStr })}
                    className={`py-2.5 px-2 text-center tabular-nums border-r border-[#242938]/40 ${
                      colTotal > 0
                        ? 'text-[#E8EAED] hover:text-[#3DD68C] hover:bg-[#3DD68C]/20 cursor-pointer font-bold'
                        : 'text-[#565B68]'
                    } ${isToday ? 'bg-[#3DD68C]/15 text-[#3DD68C]' : ''}`}
                    title={`Click to view all ${colTotal} organic leads created on ${dateStr}`}
                  >
                    {colTotal}
                  </td>
                );
              })}

              {/* Sticky Grand Total */}
              <td
                onClick={() => onCellClick({})}
                className="sticky right-[64px] z-30 bg-[#1A1E29] py-2.5 px-3 text-right font-black text-sm text-[#3DD68C] tabular-nums border-l border-[#242938] min-w-[70px] shadow-[-2px_0_4px_rgba(0,0,0,0.3)] cursor-pointer hover:underline"
                title="Grand Total: SUM(row totals) == SUM(column totals) == Unique Organic Leads"
              >
                {matrix.grand_total}
              </td>

              {/* Sticky Total % (100%) */}
              <td className="sticky right-0 z-30 bg-[#1A1E29] py-2.5 px-3 text-right font-black text-xs text-[#E8EAED] min-w-[64px]">
                100%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}

      {/* Bottom Invariant Banner */}
      <div className="px-4 py-2.5 border-t border-[#242938] bg-[#0B0E14] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8A8F9C]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-[#3DD68C]" />
          <span>
            Tracking <strong className="text-[#3DD68C] font-mono">{matrix.active_date_count ?? matrix.dates.length}</strong> active Created On dates · Column Totals (<strong className="text-[#E8EAED] font-mono">{matrix.column_totals.reduce((a, b) => a + b, 0)}</strong>) = Row Totals (<strong className="text-[#E8EAED] font-mono">{matrix.rows.reduce((a, r) => a + r.total, 0)}</strong>) = Grand Total (<strong className="text-[#E8EAED] font-mono">{matrix.grand_total}</strong>).
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span>Date Range: {matrix.start_date} → {matrix.end_date}</span>
        </div>
      </div>
    </div>
  );
};
