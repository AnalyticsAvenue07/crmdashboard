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
import { SectionHeader } from './ui/Primitives';

interface Props {
  data: AssigneeCreatedOnItem[];
  onDateClick: (date: string) => void;
}

export const AssigneeCohortChart: React.FC<Props> = ({ data, onDateClick }) => {
  const chartData = data.map((item) => {
    let label = item.date;
    try {
      const parts = item.date.split('-');
      if (parts.length === 3) {
        const months = [
          'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
          'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
        ];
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
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<Calendar className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Created-On Distribution"
        description="Original lead creation cohort in Asia/Kolkata (IST). Status changes never alter this cohort date."
        actions={
          <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
            {data.length} cohort dates active
          </span>
        }
      />

      <div className="h-56 w-full p-5">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 6, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="3 4"
              stroke="rgba(148,163,184,0.08)"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              stroke="#718099"
              tick={{ fontSize: 10.5, fill: '#9BA7BC', fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(148,163,184,0.14)' }}
            />
            <YAxis
              stroke="#718099"
              tick={{ fontSize: 10.5, fill: '#9BA7BC', fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(91,141,239,0.08)' }}
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0].payload as AssigneeCreatedOnItem & { label: string };
                  return (
                    <div
                      className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-2.5 rounded-[9px] text-[11.5px]"
                      style={{ boxShadow: 'var(--shadow-modal)' }}
                    >
                      <div className="text-[var(--text-primary)] font-semibold mb-1 font-mono">
                        {item.date} ({item.label})
                      </div>
                      <div className="text-[#8BB3FA] font-mono tabular-nums">
                        Leads:{' '}
                        <strong className="text-[var(--text-primary)]">{item.count}</strong> (
                        {item.percentage.toFixed(1)}%)
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] mt-1">
                        Click bar to inspect this cohort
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
              radius={[5, 5, 0, 0]}
              onClick={(entry: any) => entry?.date && onDateClick(entry.date)}
              className="cursor-pointer"
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill="#5B8DEF"
                  className="hover:opacity-80 transition-opacity"
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
