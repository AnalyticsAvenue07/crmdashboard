import React from 'react';
import { AssigneeCohortMatrix } from '../types/dashboard';
import { getStatusColor } from '../tokens';
import { Grid, Calendar } from 'lucide-react';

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
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const m = months[parseInt(parts[1], 10) - 1];
        return `${m} ${parseInt(parts[2], 10)}`;
      }
    } catch {
      return dateStr;
    }
    return dateStr;
  };

  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] overflow-hidden">
      <div className="p-4 border-b border-[#242938] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide flex items-center gap-2">
            <Grid className="h-4 w-4 text-[#5B8DEF]" />
            Created-On Date × Current Status Matrix
          </h3>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Current status distribution partitioned by lead origination date. Click any cell to view the exact matching leads.
          </p>
        </div>
        <span className="text-xs font-mono text-[#8A8F9C]">
          Grand Total: <strong className="text-[#5B8DEF]">{grand_total} Leads</strong>
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#1A1E29] border-b border-[#242938] text-[11px] uppercase tracking-wider text-[#8A8F9C] font-mono">
              <th className="py-2.5 px-4 sticky left-0 z-20 bg-[#1A1E29] border-r border-[#242938] min-w-[190px]">
                Current Status
              </th>
              {dates.map((d) => (
                <th
                  key={d}
                  className="py-2.5 px-3 text-right border-r border-[#242938] min-w-[75px]"
                >
                  <button
                    onClick={() => onCellClick({ cohortDate: d, count: 0 })}
                    className="hover:text-[#5B8DEF] transition cursor-pointer font-bold"
                    title={`View all leads created on ${d}`}
                  >
                    {formatDateLabel(d)}
                  </button>
                </th>
              ))}
              <th className="py-2.5 px-3 text-right font-mono min-w-[80px]">Total</th>
              <th className="py-2.5 px-3 text-right font-mono min-w-[70px]">% Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#242938]">
            {rows.map((row) => (
              <tr key={row.status} className="hover:bg-[#1A1E29]/50 transition-colors group">
                {/* Status Name */}
                <td className="py-2 px-4 sticky left-0 z-10 bg-[#12151D] group-hover:bg-[#1A1E29] transition-colors border-r border-[#242938] font-medium text-[#E8EAED]">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: getStatusColor(row.status) }}
                    />
                    <button
                      onClick={() => onCellClick({ currentStatus: row.status, count: row.total })}
                      className="hover:text-[#5B8DEF] transition cursor-pointer truncate text-left"
                      title={`Drill down into all ${row.status} leads`}
                    >
                      {row.status}
                    </button>
                  </div>
                </td>

                {/* Cohort Cells */}
                {row.cells.map((cell) => (
                  <td
                    key={cell.date}
                    className="py-2 px-3 text-right font-mono border-r border-[#242938]"
                  >
                    {cell.count > 0 ? (
                      <button
                        onClick={() =>
                          onCellClick({
                            cohortDate: cell.date,
                            currentStatus: row.status,
                            count: cell.count,
                          })
                        }
                        className="font-semibold text-[#E8EAED] hover:text-[#5B8DEF] hover:bg-[#5B8DEF]/10 px-1.5 py-0.5 rounded cursor-pointer transition"
                        title={`View ${cell.count} leads created on ${cell.date} currently in ${row.status}`}
                      >
                        {cell.count}
                      </button>
                    ) : (
                      <span className="text-[#565B68] select-none">—</span>
                    )}
                  </td>
                ))}

                {/* Row Total */}
                <td className="py-2 px-3 text-right font-mono font-bold text-[#E8EAED] border-r border-[#242938]">
                  <button
                    onClick={() => onCellClick({ currentStatus: row.status, count: row.total })}
                    className="hover:text-[#5B8DEF] cursor-pointer"
                  >
                    {row.total}
                  </button>
                </td>

                {/* Percentage */}
                <td className="py-2 px-3 text-right font-mono text-[#8A8F9C]">
                  {row.percentage.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>

          {/* Daily Totals Footer */}
          <tfoot>
            <tr className="bg-[#1A1E29] font-mono text-xs font-bold border-t-2 border-[#242938] text-[#E8EAED]">
              <td className="py-2.5 px-4 sticky left-0 z-20 bg-[#1A1E29] border-r border-[#242938]">
                TOTAL
              </td>
              {dates.map((d, idx) => (
                <td key={d} className="py-2.5 px-3 text-right border-r border-[#242938] text-[#5B8DEF]">
                  <button
                    onClick={() => onCellClick({ cohortDate: d, count: daily_totals[idx] || 0 })}
                    className="hover:underline cursor-pointer"
                    title={`View all leads created on ${d}`}
                  >
                    {daily_totals[idx] || 0}
                  </button>
                </td>
              ))}
              <td className="py-2.5 px-3 text-right text-[#5B8DEF] border-r border-[#242938]">
                {grand_total}
              </td>
              <td className="py-2.5 px-3 text-right">100.0%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
