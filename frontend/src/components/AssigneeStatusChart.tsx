import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { AssigneeStatusDistributionItem } from '../types/dashboard';
import { getStatusColor } from '../tokens';

interface Props {
  data: AssigneeStatusDistributionItem[];
  totalLeads: number;
  onStatusClick: (status: string) => void;
}

export const AssigneeStatusChart: React.FC<Props> = ({
  data,
  totalLeads,
  onStatusClick,
}) => {
  const activeItems = data.filter((item) => item.count > 0);

  return (
    <div className="tc-card p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 flex flex-col items-center justify-center">
        <div className="relative w-full h-56 flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={activeItems}
                dataKey="count"
                nameKey="status"
                cx="50%"
                cy="50%"
                innerRadius={62}
                outerRadius={90}
                paddingAngle={2.2}
                cornerRadius={3}
                onClick={(entry: any) => entry?.status && onStatusClick(entry.status)}
                className="cursor-pointer"
              >
                {activeItems.map((entry) => (
                  <Cell
                    key={`cell-${entry.status}`}
                    fill={getStatusColor(entry.status)}
                    stroke="#0F1523"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const item = payload[0].payload as AssigneeStatusDistributionItem;
                    return (
                      <div
                        className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-2 rounded-[9px] text-[11.5px]"
                        style={{ boxShadow: 'var(--shadow-modal)' }}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: getStatusColor(item.status) }}
                          />
                          <span className="font-semibold text-[var(--text-primary)]">
                            {item.status}
                          </span>
                        </div>
                        <div className="text-[var(--text-secondary)] font-mono tabular-nums">
                          Leads:{' '}
                          <strong className="text-[var(--text-primary)]">{item.count}</strong> (
                          {item.percentage.toFixed(1)}%)
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
            </PieChart>
          </ResponsiveContainer>

          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-[26px] font-semibold font-mono text-[var(--text-primary)] tracking-[-0.03em] tabular-nums leading-none">
              {totalLeads}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-[0.06em] mt-1">
              Total Leads
            </span>
          </div>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] text-center mt-2">
          Click any segment to drill into matching leads
        </p>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center space-y-2.5">
        <div className="flex items-center justify-between text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)] font-medium">
          <span>Current Status</span>
          <div className="flex items-center gap-6">
            <span>Leads</span>
            <span className="w-12 text-right">Share</span>
          </div>
        </div>

        <div className="space-y-1.5 overflow-y-auto max-h-60 pr-1">
          {activeItems.map((item) => (
            <button
              key={item.status}
              type="button"
              onClick={() => onStatusClick(item.status)}
              className="w-full group flex flex-col gap-1.5 p-2 rounded-[8px] hover:bg-[var(--bg-elevated)]/70 transition text-left cursor-pointer"
            >
              <div className="flex items-center justify-between text-[12px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: getStatusColor(item.status) }}
                  />
                  <span className="text-[var(--text-primary)] font-medium group-hover:text-[#8BB3FA] transition truncate">
                    {item.status}
                  </span>
                </div>
                <div className="flex items-center gap-6 shrink-0 font-mono tabular-nums text-[12px]">
                  <span className="font-semibold text-[var(--text-primary)]">{item.count}</span>
                  <span className="text-[var(--text-muted)] w-12 text-right">
                    {item.percentage.toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="w-full bg-white/[0.06] rounded-full h-1 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    backgroundColor: getStatusColor(item.status),
                    width: `${Math.min(100, item.percentage)}%`,
                  }}
                />
              </div>
            </button>
          ))}
          {activeItems.length === 0 && (
            <div className="text-center py-6 text-[12px] text-[var(--text-muted)]">
              No leads currently assigned.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
