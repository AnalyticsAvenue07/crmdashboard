import React from 'react';
import { AssigneeCohortMatrix } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { Grid } from 'lucide-react';
import { SectionHeader } from './ui/Primitives';

interface Props {
  matrix: AssigneeCohortMatrix;
  onCellClick: (params: { cohortDate?: string; currentStatus?: string; count: number }) => void;
}

export const AssigneeStatusMatrix: React.FC<Props> = ({ matrix, onCellClick }) => {
  const { dates, rows, daily_totals, grand_total } = matrix;

  const formatDateLabel = (dateStr: string) => {
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const months = [
          'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
          'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
        ];
        const m = months[parseInt(parts[1], 10) - 1];
        return `${m} ${parseInt(parts[2], 10)}`;
      }
    } catch {
      return dateStr;
    }
    return dateStr;
  };

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<Grid className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Created-On Date × Current Status Matrix"
        description="Current status distribution partitioned by lead origination date. Click any cell to view exact leads."
        actions={
          <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
            Grand Total:{' '}
            <strong className="text-[#8BB3FA]">{grand_total} Leads</strong>
          </span>
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full text-[12px] text-left border-separate border-spacing-0">
          <thead>
            <tr className="bg-[#121A2C] text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] font-semibold">
              <th className="py-3 px-4 sticky left-0 z-20 bg-[#121A2C] border-r border-b border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] min-w-[190px]">
                Current Status
              </th>
              {dates.map((d) => (
                <th
                  key={d}
                  className="py-2.5 px-3 text-right border-r border-b border-[var(--border-subtle)] min-w-[74px]"
                >
                  <button
                    type="button"
                    onClick={() => onCellClick({ cohortDate: d, count: 0 })}
                    className="hover:text-[#8BB3FA] transition cursor-pointer font-mono font-semibold"
                    title={`View all leads created on ${d}`}
                  >
                    {formatDateLabel(d)}
                  </button>
                </th>
              ))}
              <th className="py-3 px-3 text-right border-r border-b border-[var(--border-default)] min-w-[78px]">
                Total
              </th>
              <th className="py-3 px-3 text-right border-b border-[var(--border-default)] min-w-[72px]">
                % Share
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.status} className="group transition-colors hover:bg-[#161F33]/55">
                <td className="py-2.5 px-4 sticky left-0 z-10 bg-[#0F1523] group-hover:bg-[#161F33] transition-colors border-r border-b border-[var(--border-subtle)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.35)] font-medium text-[var(--text-primary)]">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: getStatusColor(row.status) }}
                    />
                    <button
                      type="button"
                      onClick={() => onCellClick({ currentStatus: row.status, count: row.total })}
                      className="hover:text-[#8BB3FA] transition cursor-pointer truncate text-left"
                      title={`Drill down into all ${row.status} leads`}
                    >
                      {row.status}
                    </button>
                  </div>
                </td>

                {row.cells.map((cell) => (
                  <td
                    key={cell.date}
                    className="py-2 px-3 text-right font-mono tabular-nums border-r border-b border-[var(--border-subtle)]"
                  >
                    {cell.count > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onCellClick({
                            cohortDate: cell.date,
                            currentStatus: row.status,
                            count: cell.count,
                          })
                        }
                        className="font-semibold text-[var(--text-primary)] hover:text-[#8BB3FA] hover:bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded-[5px] cursor-pointer transition"
                        title={`View ${cell.count} leads created on ${cell.date} currently in ${row.status}`}
                      >
                        {cell.count}
                      </button>
                    ) : (
                      <span className="text-[var(--text-disabled)] select-none">—</span>
                    )}
                  </td>
                ))}

                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)] border-r border-b border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => onCellClick({ currentStatus: row.status, count: row.total })}
                    className="hover:text-[#8BB3FA] cursor-pointer"
                  >
                    {row.total}
                  </button>
                </td>

                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                  {row.percentage.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="bg-[#121A2C] font-mono text-[12px] font-semibold text-[var(--text-primary)]">
              <td className="py-3 px-4 sticky left-0 z-20 bg-[#121A2C] border-r border-t border-[var(--border-default)] shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] uppercase tracking-[0.04em] text-[10.5px] text-[var(--text-secondary)]">
                Total
              </td>
              {dates.map((d, idx) => (
                <td
                  key={d}
                  className="py-3 px-3 text-right border-r border-t border-[var(--border-default)] text-[#8BB3FA] tabular-nums"
                >
                  <button
                    type="button"
                    onClick={() => onCellClick({ cohortDate: d, count: daily_totals[idx] || 0 })}
                    className="hover:underline cursor-pointer"
                    title={`View all leads created on ${d}`}
                  >
                    {daily_totals[idx] || 0}
                  </button>
                </td>
              ))}
              <td className="py-3 px-3 text-right text-[#8BB3FA] border-r border-t border-[var(--border-default)] tabular-nums">
                {grand_total}
              </td>
              <td className="py-3 px-3 text-right text-[var(--success)] border-t border-[var(--border-default)] tabular-nums">
                100.0%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
