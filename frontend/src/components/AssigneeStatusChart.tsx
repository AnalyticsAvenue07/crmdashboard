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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#12151D] border border-[#242938] rounded-[6px] p-5">
      {/* Left Column: Donut Chart with Center Total Leads */}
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
                innerRadius={65}
                outerRadius={92}
                paddingAngle={2}
                onClick={(entry: any) => entry?.status && onStatusClick(entry.status)}
                className="cursor-pointer"
              >
                {activeItems.map((entry) => (
                  <Cell
                    key={`cell-${entry.status}`}
                    fill={getStatusColor(entry.status)}
                    stroke="#12151D"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const item = payload[0].payload as AssigneeStatusDistributionItem;
                    return (
                      <div className="bg-[#1A1E29] border border-[#242938] px-3 py-2 rounded shadow-lg text-xs font-mono">
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: getStatusColor(item.status) }}
                          />
                          <span className="font-semibold text-[#E8EAED]">{item.status}</span>
                        </div>
                        <div className="text-[#8A8F9C]">
                          Leads: <strong className="text-[#E8EAED]">{item.count}</strong> ({item.percentage.toFixed(1)}%)
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
            </PieChart>
          </ResponsiveContainer>

          {/* Center KPI Total Leads */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-bold font-mono text-[#E8EAED] tracking-tight">
              {totalLeads}
            </span>
            <span className="text-[10px] text-[#8A8F9C] uppercase font-mono tracking-wider font-semibold">
              Total Leads
            </span>
          </div>
        </div>
        <p className="text-[11px] text-[#8A8F9C] text-center mt-2 font-mono">
          Click any segment to drill down into matching leads
        </p>
      </div>

      {/* Right Column: Horizontal Bar Chart & Status List */}
      <div className="lg:col-span-7 flex flex-col justify-center space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase text-[#8A8F9C] pb-2 border-b border-[#242938]">
          <span>Current Status</span>
          <div className="flex items-center gap-6">
            <span>Leads</span>
            <span className="w-12 text-right">% of Assignee</span>
          </div>
        </div>

        <div className="space-y-2 overflow-y-auto max-h-60 pr-1">
          {activeItems.map((item) => (
            <button
              key={item.status}
              onClick={() => onStatusClick(item.status)}
              className="w-full group flex flex-col gap-1 p-1.5 rounded hover:bg-[#1A1E29] transition text-left cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: getStatusColor(item.status) }}
                  />
                  <span className="text-[#E8EAED] font-medium group-hover:text-[#5B8DEF] transition truncate">
                    {item.status}
                  </span>
                </div>
                <div className="flex items-center gap-6 shrink-0 font-mono text-xs">
                  <span className="font-semibold text-[#E8EAED]">{item.count}</span>
                  <span className="text-[#8A8F9C] w-12 text-right">
                    {item.percentage.toFixed(1)}%
                  </span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="w-full bg-[#1A1E29] rounded-full h-1 overflow-hidden">
                <div
                  className="h-1 rounded-full transition-all duration-500"
                  style={{
                    backgroundColor: getStatusColor(item.status),
                    width: `${Math.min(100, item.percentage)}%`,
                  }}
                />
              </div>
            </button>
          ))}
          {activeItems.length === 0 && (
            <div className="text-center py-6 text-xs text-[#8A8F9C] font-mono">
              No leads currently assigned.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
