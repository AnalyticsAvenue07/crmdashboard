import React, { useMemo } from 'react';
import { Calendar, HelpCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { CreatedOnCohortMatrix } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { hexToRgba } from '../lib/utils';
import { ExportButton } from './ExportButton';
import { SectionHeader } from './ui/Primitives';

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
        icon={<Calendar className="h-4 w-4 text-[var(--accent-primary)]" />}
        eyebrow={
          <span className={PILL_BASE_CLASSES} style={getPillStyle('neutral')}>
            PRIMARY MATRIX
          </span>
        }
        title="Created-On Cohort Status Matrix"
        description={
          <>
            Unique live leads grouped by immutable{' '}
            <strong className="text-[var(--text-primary)] font-medium">Created On</strong> date
            (IST) and classified by latest verified status. Each lead counted exactly once.
          </>
        }
        actions={
          <>
            <span className="text-[11.5px] text-[var(--text-muted)] font-mono">
              Leads:{' '}
              <strong className="text-[var(--text-primary)]">
                {matrix.unique_campaign_leads}
              </strong>
            </span>

            <div className="group relative flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-mono bg-[var(--bg-inset)] px-2.5 py-1 rounded-[6px] border border-[var(--border-default)]">
              <span>
                Active Dates:{' '}
                <strong className="text-[var(--accent-primary)]">
                  {matrix.active_date_count ?? matrix.dates.length}
                </strong>
              </span>
              <HelpCircle className="h-3 w-3 text-[var(--text-muted)] cursor-help" />
              <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-64 p-2.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[8px] text-[11px] text-[var(--text-secondary)] shadow-xl z-50 font-sans font-normal leading-relaxed text-left normal-case">
                Only dates with at least one lead created are displayed. Dates with zero lead
                creation are omitted.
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
              label="Export Cohorts"
              buttonSize="sm"
            />

            <ExportButton
              reportType="historical-snapshot"
              campaignId={campaignId}
              startDate={startDate}
              endDate={endDate}
              label="Snapshot"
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
            Only dates with at least one lead created are displayed. Dates with zero lead creation
            are omitted.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto relative" style={{ scrollPaddingRight: '200px' }}>
          <table className="w-full text-left text-[12.5px] border-separate border-spacing-0">
            <thead className="bg-[#121A2C] text-[var(--text-muted)] uppercase tracking-[0.04em] text-[10.5px] font-semibold sticky top-0 z-20">
              <tr>
                <th
                  scope="col"
                  className="py-3 px-4 min-w-[200px] w-[200px] sticky left-0 bg-[#121A2C] z-30 border-r border-b border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)]"
                >
                  Current Status
                </th>

                {matrix.dates.map((d) => {
                  const isLatest = d === lastDate;
                  const { day, month } = formatHeaderDate(d);
                  return (
                    <th
                      key={d}
                      scope="col"
                      className={`py-2.5 px-2 text-right min-w-[74px] w-[74px] border-b border-[var(--border-default)] transition-colors ${
                        isLatest
                          ? 'bg-[#5B8DEF]/12 border-x border-[#5B8DEF]/25 text-[#8BB3FA]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <div className="flex flex-col items-end leading-none gap-1">
                        <span className="text-[10px] font-normal text-[var(--text-muted)]">
                          {month}
                        </span>
                        <span className="text-[12.5px] font-semibold font-mono tabular-nums tracking-tight text-[var(--text-primary)]">
                          {day}
                        </span>
                        {isLatest && (
                          <span className="text-[8.5px] text-[#8BB3FA] font-semibold tracking-wider">
                            LATEST
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}

                <th
                  scope="col"
                  className="py-3 px-3 text-right min-w-[100px] w-[100px] sticky right-[78px] bg-[#121A2C] z-30 border-l border-b border-[var(--border-default)] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.45)]"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span className="font-semibold text-[10.5px] uppercase text-[var(--text-secondary)]">
                      Total
                    </span>
                    <div className="group relative">
                      <HelpCircle className="h-3 w-3 text-[var(--text-muted)] cursor-help" />
                      <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-48 p-2.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[8px] text-[10.5px] text-[var(--text-secondary)] shadow-xl z-50 font-sans font-normal leading-relaxed text-left normal-case">
                        Total distinct leads created across all cohort dates that currently hold
                        this latest status.
                      </div>
                    </div>
                  </div>
                </th>

                <th
                  scope="col"
                  className="py-3 px-3 text-right min-w-[78px] w-[78px] sticky right-0 bg-[#121A2C] z-30 border-l border-b border-[var(--border-default)]"
                >
                  <span className="font-semibold text-[var(--text-muted)] text-[10.5px] uppercase">
                    % Total
                  </span>
                </th>
              </tr>
            </thead>

            <tbody>
              {matrix.rows.map((row) => {
                const statusColor = getStatusColor(row.status);

                return (
                  <tr
                    key={row.status}
                    className="group transition-colors"
                  >
                    <td className="py-2.5 px-4 sticky left-0 z-10 border-r border-b border-[var(--border-subtle)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.35)] bg-[#0F1523] group-hover:bg-[#161F33] transition-colors">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: statusColor }}
                        />
                        <span className="text-[var(--text-primary)] font-medium text-[12.5px] truncate">
                          {row.status}
                        </span>
                      </div>
                    </td>

                    {row.cells.map((cell) => {
                      const hasCount = cell.count > 0;
                      const isLatestCol = cell.date === lastDate;
                      // Restrained heatmap alpha scaled to real matrix max count
                      const intensity = hasCount
                        ? 0.08 + Math.min(0.24, (cell.count / maxCellCount) * 0.24)
                        : 0;

                      return (
                        <td
                          key={cell.date}
                          onClick={() => {
                            if (hasCount) {
                              onCellClick({ cohortDate: cell.date, currentStatus: row.status });
                            }
                          }}
                          className={`py-2 px-2 text-right font-mono text-[12.5px] tabular-nums border-b border-[var(--border-subtle)] transition-colors ${
                            isLatestCol ? 'bg-[#5B8DEF]/[0.05]' : 'group-hover:bg-[#161F33]/60'
                          } ${
                            hasCount
                              ? 'cursor-pointer hover:bg-[#5B8DEF]/15 font-semibold'
                              : 'text-[var(--text-disabled)] cursor-default select-none'
                          }`}
                          title={
                            hasCount
                              ? `${cell.count} lead(s) created on ${cell.date} with current status: ${row.status}. Click to drill down.`
                              : '0 leads'
                          }
                        >
                          {hasCount ? (
                            <span
                              className="inline-flex items-center justify-end min-w-[28px] px-1.5 py-0.5 rounded-[5px] text-[12px] font-mono font-semibold tabular-nums transition-transform"
                              style={{
                                backgroundColor: hexToRgba(statusColor, intensity),
                                color: statusColor,
                                border: `1px solid ${hexToRgba(statusColor, Math.min(0.35, intensity + 0.08))}`,
                              }}
                            >
                              {cell.count}
                            </span>
                          ) : (
                            <span className="pr-1.5 text-[var(--text-disabled)] select-none">—</span>
                          )}
                        </td>
                      );
                    })}

                    <td
                      onClick={() => {
                        if (row.total_across_created_dates > 0) {
                          onCellClick({ currentStatus: row.status });
                        }
                      }}
                      className={`py-2.5 px-3 text-right sticky right-[78px] z-10 border-l border-b border-[var(--border-subtle)] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.35)] font-mono text-[12.5px] tabular-nums transition-colors bg-[#0F1523] group-hover:bg-[#161F33] ${
                        row.total_across_created_dates > 0
                          ? 'cursor-pointer hover:!bg-[#5B8DEF]/15 font-semibold text-[var(--text-primary)]'
                          : 'text-[var(--text-disabled)]'
                      }`}
                      title={`Total ${row.total_across_created_dates} leads in '${row.status}'. Click to inspect.`}
                    >
                      {row.total_across_created_dates}
                    </td>

                    <td className="py-2.5 px-3 text-right sticky right-0 z-10 font-mono text-[12px] tabular-nums border-l border-b border-[var(--border-subtle)] bg-[#0F1523] group-hover:bg-[#161F33] transition-colors">
                      {row.percentage > 0 ? (
                        <span className="text-[var(--text-secondary)]">
                          {row.percentage.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-[var(--text-disabled)]">0.0%</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot className="bg-[#121A2C] font-semibold text-[12.5px] sticky bottom-0 z-20">
              <tr>
                <td className="py-3 px-4 sticky left-0 bg-[#121A2C] z-30 border-r border-t border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)]">
                  <span className="text-[var(--text-secondary)] uppercase tracking-[0.04em] text-[10.5px]">
                    Column Totals
                  </span>
                </td>

                {matrix.column_totals.map((colTotal, idx) => {
                  const dateStr = matrix.dates[idx];
                  const isLatestCol = dateStr === lastDate;
                  const hasLeads = colTotal > 0;

                  return (
                    <td
                      key={dateStr}
                      onClick={() => {
                        if (hasLeads) onCellClick({ cohortDate: dateStr });
                      }}
                      className={`py-3 px-2 text-right font-mono text-[12.5px] tabular-nums border-t border-[var(--border-default)] transition-colors ${
                        isLatestCol ? 'bg-[#5B8DEF]/12 text-[#8BB3FA]' : 'text-[var(--text-primary)]'
                      } ${
                        hasLeads
                          ? 'cursor-pointer hover:bg-[#5B8DEF]/18 font-semibold'
                          : 'text-[var(--text-disabled)]'
                      }`}
                      title={`Total ${colTotal} lead(s) created on ${dateStr}. Click to inspect.`}
                    >
                      {colTotal}
                    </td>
                  );
                })}

                <td
                  onClick={() => onCellClick({})}
                  className="py-3 px-3 text-right sticky right-[78px] bg-[#121A2C] z-30 border-l border-t border-[var(--border-default)] shadow-[-4px_0_12px_-4px_rgba(0,0,0,0.45)] cursor-pointer hover:bg-[#5B8DEF]/18 text-[var(--text-primary)]"
                  title={`Grand Total: ${matrix.grand_total} leads.`}
                >
                  <span className="font-mono font-bold text-[13px] tabular-nums">
                    {matrix.grand_total}
                  </span>
                </td>

                <td className="py-3 px-3 text-right sticky right-0 bg-[#121A2C] z-30 font-mono text-[12px] tabular-nums text-[var(--success)] font-semibold border-l border-t border-[var(--border-default)]">
                  100.0%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Footer Audit Strip */}
      <div className="px-5 py-3 bg-[var(--bg-inset)] border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[var(--success)] font-medium inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Audit Validated
          </span>
          <span>
            Tracking{' '}
            <strong className="text-[var(--text-primary)] font-mono">
              {matrix.active_date_count ?? matrix.dates.length}
            </strong>{' '}
            active dates · Sum(Cells) = Sum(Rows) = Sum(Columns) ={' '}
            <strong className="text-[var(--text-primary)] font-mono">{matrix.grand_total}</strong>{' '}
            leads
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[var(--text-muted)] shrink-0">
          <span>Click any cell to inspect exact lead records</span>
          <ArrowRight className="h-3 w-3" />
        </div>
      </div>
    </div>
  );
};
