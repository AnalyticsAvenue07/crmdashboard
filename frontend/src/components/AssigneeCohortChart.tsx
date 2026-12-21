import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { AssigneeCreatedOnItem } from '../types/dashboard';
import { Calendar } from 'lucide-react';

interface Props {
  data: AssigneeCreatedOnItem[];
  onDateClick: (date: string) => void;
}

export const AssigneeCohortChart: React.FC<Props> = ({ data, onDateClick }) => {
  // Format dates for display (e.g. 2026-09-02 -> Sep 2)
  const chartData = data.map((item) => {
    let label = item.date;
    try {
      const parts = item.date.split('-');
      if (parts.length === 3) {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const m = months[parseInt(parts[1], 10) - 1];
        label = `${m} ${parseInt(parts[2], 10)}`;
      }
    } catch {
      label = item.date;
    }
    return {
      ...item,
      label,
    };
  });

  return (
    <div className="bg-[#12151D] border border-[#242938] rounded-[6px] p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED] uppercase tracking-wide flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#5B8DEF]" />
            Created-On Distribution (Assignment Trend)
          </h3>
          <p className="text-xs text-[#8A8F9C] mt-0.5">
            Original lead creation cohort in Asia/Kolkata (IST). Status changes never alter this cohort date.
          </p>
        </div>
        <span className="text-xs font-mono text-[#8A8F9C]">
          {data.length} Cohort Dates Active
        </span>
      </div>

      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#242938" vertical={false} />
            <XAxis
              dataKey="label"
              stroke="#8A8F9C"
              tick={{ fontSize: 11, fill: '#8A8F9C' }}
              tickLine={false}
              axisLine={{ stroke: '#242938' }}
            />
            <YAxis
              stroke="#8A8F9C"
              tick={{ fontSize: 11, fill: '#8A8F9C' }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0].payload as AssigneeCreatedOnItem & { label: string };
                  return (
                    <div className="bg-[#1A1E29] border border-[#242938] px-3 py-2 rounded shadow-lg text-xs font-mono">
                      <div className="text-[#E8EAED] font-semibold mb-1">
                        Cohort: {item.date} ({item.label})
                      </div>
                      <div className="text-[#5B8DEF]">
                        Leads Created: <strong className="text-white">{item.count}</strong> ({item.percentage.toFixed(1)}%)
                      </div>
                      <div className="text-[10px] text-[#8A8F9C] mt-1 italic">
                        Click bar to drill down into this cohort
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Bar
              dataKey="count"
              fill="#5B8DEF"
              radius={[3, 3, 0, 0]}
              onClick={(entry: any) => entry?.date && onDateClick(entry.date)}
              className="cursor-pointer hover:opacity-80 transition"
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill="#5B8DEF" />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
