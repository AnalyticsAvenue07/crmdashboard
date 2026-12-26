import React, { useMemo } from 'react';
import { Calendar, HelpCircle, ShieldCheck, Leaf } from 'lucide-react';
import { OrganicCohortMatrix } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { hexToRgba } from '../lib/utils';
import { ExportButton } from './ExportButton';
import { SectionHeader } from './ui/Primitives';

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
  const maxCellCount = useMemo(() => {
    if (!matrix) return 1;
    let max = 1;
    for (const row of matrix.rows) {
      for (const cell of row.cells) {
        if (cell.count > max) max = cell.count;
      }
    }
    return max;
  }, [matrix]);

  if (!matrix) return null;

  const lastDate = matrix.dates[matrix.dates.length - 1];

  const formatHeaderDate = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const day = parts[2];
      const monthNum = parseInt(parts[1], 10);
      const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
      ];
      return { day, month: months[monthNum - 1] || parts[1] };
    }
    return { day: dateStr, month: '' };
  };

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<Calendar className="h-4 w-4 text-[var(--success)]" />}
        eyebrow={
          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <Leaf className="h-3 w-3" />
            ORGANIC SCOPE
          </span>
        }
        title="Organic Created-On Cohort Status Matrix"
        description={
          <>
            Organic leads grouped by immutable{' '}
            <strong className="text-[var(--text-primary)] font-medium">Created On</strong> date
            (IST) and classified by current TeleCRM status. Each Organic Lead appears in exactly
            one cell.
          </>
        }
        actions={
          <>
            <span className="text-[11.5px] text-[var(--text-muted)] font-mono">
              Organic Leads:{' '}
              <strong className="text-[var(--text-primary)]">{matrix.unique_organic_leads}</strong>
            </span>

            <div className="group relative flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-mono bg-[var(--bg-inset)] px-2.5 py-1 rounded-[6px] border border-[var(--border-default)]">
              <span>
                Active Dates:{' '}
                <strong className="text-[var(--success)]">
                  {matrix.active_date_count ?? matrix.dates.length}
                </strong>
              </span>
              <HelpCircle className="h-3 w-3 text-[var(--text-muted)] cursor-help" />
              <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-64 p-2.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[8px] text-[11px] text-[var(--text-secondary)] shadow-xl z-50 font-sans font-normal leading-relaxed text-left normal-case">
                Only dates with at least one Organic Lead created are displayed. Dates with zero
                lead creation are omitted.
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
              label="Export Cohorts"
              buttonSize="sm"
            />
          </>
        }
      />

      {matrix.dates.length === 0 ? (
        <div className="p-10 text-center text-[var(--text-muted)] text-[12px] space-y-1.5">
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            No leads were created in the selected date range.
          </p>
          <p>
            Only dates with at least one Organic Lead created are displayed. Dates with zero lead
            creation are omitted.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto relative">
          <table className="w-full text-[12px] border-separate border-spacing-0">
            <thead>
              <tr className="bg-[#121A2C] text-[var(--text-muted)] font-mono">
                <th className="sticky left-0 z-30 bg-[#121A2C] text-left py-3 px-4 font-semibold text-[10.5px] font-sans text-[var(--text-secondary)] uppercase tracking-[0.04em] border-r border-b border-[var(--border-default)] min-w-[200px] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)]">
                  Status
                </th>

                {matrix.dates.map((dateStr) => {
                  const isToday = dateStr === lastDate;
                  const { day, month } = formatHeaderDate(dateStr);

                  return (
                    <th
                      key={dateStr}
                      className={`py-2.5 px-2 text-center font-normal min-w-[62px] border-r border-b border-[var(--border-subtle)] ${
                        isToday ? 'bg-[#34D399]/10 text-[var(--success)]' : ''
                      }`}
                    >
                      <div className="flex flex-col items-center leading-none gap-1">
                        <span className="text-[10px] text-[var(--text-muted)]">{month}</span>
                        <span
                          className={`text-[12px] font-semibold font-mono ${
                            isToday ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {day}
                        </span>
                        {isToday && (
                          <span className="text-[8px] font-bold text-[var(--success)] tracking-wider uppercase">
                            Latest
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}

                <th className="sticky right-[66px] z-30 bg-[#121A2C] text-right py-3 px-3 font-semibold text-[10.5px] font-sans text-[var(--text-secondary)] uppercase tracking-[0.04em] border-l border-b border-[var(--border-default)] min-w-[74px] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.45)]">
                  <div
                    className="flex items-center justify-end gap-1"
                    title="Number of unique Organic Leads currently in this status across the displayed Created On cohorts."
                  >
                    <span>Total</span>
                    <HelpCircle className="h-3 w-3 text-[var(--text-muted)]" />
                  </div>
                </th>

                <th className="sticky right-0 z-30 bg-[#121A2C] text-right py-3 px-3 font-semibold text-[10.5px] font-sans text-[var(--text-muted)] uppercase tracking-[0.04em] border-l border-b border-[var(--border-default)] min-w-[66px]">
                  %
                </th>
              </tr>
            </thead>

            <tbody className="font-mono text-[12px]">
              {matrix.rows.map((row) => {
                const statusColor = getStatusColor(row.status);

                return (
                  <tr key={row.status} className="group transition-colors">
                    <td className="sticky left-0 z-20 bg-[#0F1523] group-hover:bg-[#161F33] py-2.5 px-4 border-r border-b border-[var(--border-subtle)] font-sans font-medium text-[var(--text-primary)] min-w-[200px] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.35)] transition-colors">
                      <button
                        type="button"
                        onClick={() => onCellClick({ currentStatus: row.status })}
                        className="flex items-center gap-2 hover:text-[var(--success)] transition text-left cursor-pointer w-full"
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: statusColor }}
                        />
                        <span className="truncate">{row.status}</span>
                      </button>
                    </td>

                    {row.cells.map((cell) => {
                      const isToday = cell.date === lastDate;
                      const count = cell.count;
                      const intensity =
                        count > 0
                          ? 0.08 + Math.min(0.24, (count / maxCellCount) * 0.24)
                          : 0;

                      return (
                        <td
                          key={cell.date}
                          onClick={() =>
                            count > 0 &&
                            onCellClick({ cohortDate: cell.date, currentStatus: row.status })
                          }
                          className={`py-2 px-2 text-center tabular-nums transition-colors border-r border-b border-[var(--border-subtle)] ${
                            count > 0
                              ? 'font-semibold hover:bg-[#34D399]/15 cursor-pointer'
                              : 'text-[var(--text-disabled)] select-none group-hover:bg-[#161F33]/50'
                          } ${isToday ? 'bg-[#34D399]/[0.05]' : ''}`}
                        >
                          {count > 0 ? (
                            <span
                              className="inline-flex items-center justify-center min-w-[26px] px-1.5 py-0.5 rounded-[5px] text-[11.5px] font-semibold"
                              style={{
                                backgroundColor: hexToRgba(statusColor, intensity),
                                color: statusColor,
                                border: `1px solid ${hexToRgba(statusColor, Math.min(0.35, intensity + 0.08))}`,
                              }}
                            >
                              {count}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}

                    <td
                      onClick={() => row.total > 0 && onCellClick({ currentStatus: row.status })}
                      className={`sticky right-[66px] z-20 bg-[#0F1523] group-hover:bg-[#161F33] py-2.5 px-3 text-right font-semibold tabular-nums border-l border-b border-[var(--border-subtle)] min-w-[74px] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.35)] transition-colors ${
                        row.total > 0
                          ? 'text-[var(--text-primary)] hover:text-[var(--success)] cursor-pointer'
                          : 'text-[var(--text-disabled)]'
                      }`}
                    >
                      {row.total}
                    </td>

                    <td className="sticky right-0 z-20 bg-[#0F1523] group-hover:bg-[#161F33] py-2.5 px-3 text-right text-[var(--text-secondary)] tabular-nums border-l border-b border-[var(--border-subtle)] min-w-[66px] transition-colors">
                      {row.percentage}%
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-[#121A2C] font-mono text-[12px] font-semibold">
                <td className="sticky left-0 z-30 bg-[#121A2C] py-3 px-4 text-left font-sans uppercase tracking-[0.04em] text-[10.5px] text-[var(--text-secondary)] border-r border-t border-[var(--border-default)] min-w-[200px] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)]">
                  Cohort Total
                </td>

                {matrix.column_totals.map((colTotal, idx) => {
                  const dateStr = matrix.dates[idx];
                  const isToday = dateStr === lastDate;

                  return (
                    <td
                      key={dateStr}
                      onClick={() => colTotal > 0 && onCellClick({ cohortDate: dateStr })}
                      className={`py-3 px-2 text-center tabular-nums border-r border-t border-[var(--border-default)] ${
                        colTotal > 0
                          ? 'text-[var(--text-primary)] hover:text-[var(--success)] hover:bg-[#34D399]/15 cursor-pointer font-semibold'
                          : 'text-[var(--text-disabled)]'
                      } ${isToday ? 'bg-[#34D399]/10 text-[var(--success)]' : ''}`}
                      title={`Click to view all ${colTotal} organic leads created on ${dateStr}`}
                    >
                      {colTotal}
                    </td>
                  );
                })}

                <td
                  onClick={() => onCellClick({})}
                  className="sticky right-[66px] z-30 bg-[#121A2C] py-3 px-3 text-right font-bold text-[13px] text-[var(--success)] tabular-nums border-l border-t border-[var(--border-default)] min-w-[74px] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.45)] cursor-pointer hover:underline"
                  title="Grand Total: SUM(row totals) == SUM(column totals) == Unique Organic Leads"
                >
                  {matrix.grand_total}
                </td>

                <td className="sticky right-0 z-30 bg-[#121A2C] py-3 px-3 text-right font-semibold text-[12px] text-[var(--text-primary)] border-l border-t border-[var(--border-default)] min-w-[66px]">
                  100%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
        <div className="flex items-center gap-2 flex-wrap">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" />
          <span>
            Tracking{' '}
            <strong className="text-[var(--success)] font-mono">
              {matrix.active_date_count ?? matrix.dates.length}
            </strong>{' '}
            active dates · Column Totals (
            <strong className="text-[var(--text-primary)] font-mono">
              {matrix.column_totals.reduce((a, b) => a + b, 0)}
            </strong>
            ) = Row Totals (
            <strong className="text-[var(--text-primary)] font-mono">
              {matrix.rows.reduce((a, r) => a + r.total, 0)}
            </strong>
            ) = Grand Total (
            <strong className="text-[var(--text-primary)] font-mono">{matrix.grand_total}</strong>).
          </span>
        </div>
        <span className="font-mono text-[11px]">
          Range: {matrix.start_date} → {matrix.end_date}
        </span>
      </div>
    </div>
  );
};
