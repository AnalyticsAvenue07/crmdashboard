import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { StatusTrendResponse } from '../types/dashboard';
import { STATUS_CHART_COLORS } from '../tokens';
import { SectionHeader } from './ui/Primitives';

interface StatusTrendChartProps {
  trends?: StatusTrendResponse;
}

const ORDERED_STATUSES = [
  'Won',
  'Presentation Done',
  'Presentation Scheduled',
  'Fresh Leads',
  'Call Back Later',
  'Future Prospect',
  'Fee Pending',
  'Call Not Picked',
  'Lost',
  'Not Interested',
  'Wrong Number',
];

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload || !payload.length) return null;

  const activeItems = payload
    .filter((p: any) => p.value > 0)
    .sort((a: any, b: any) => (b.value || 0) - (a.value || 0));

  const total = activeItems.reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);

  return (
    <div
      className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[10px] p-3 min-w-[210px] max-w-[260px] text-[11.5px]"
      style={{ boxShadow: 'var(--shadow-modal)' }}
    >
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)] gap-3">
        <span className="font-semibold text-[var(--text-primary)] font-mono">{label}</span>
        <span className="font-mono font-semibold text-[#8BB3FA] tabular-nums">
          Total: {total}
        </span>
      </div>
      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {activeItems.map((item: any) => (
          <div key={item.name} className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: item.color || item.stroke }}
              />
              <span className="text-[var(--text-secondary)] truncate">{item.name}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
              <span className="font-semibold text-[var(--text-primary)]">{item.value}</span>
              <span className="text-[var(--text-muted)] text-[10px] w-8 text-right">
                {total > 0 ? `${Math.round((item.value / total) * 100)}%` : '0%'}
              </span>
            </div>
          </div>
        ))}
        {activeItems.length === 0 && (
          <span className="text-[var(--text-muted)] text-[11px]">No active leads</span>
        )}
      </div>
    </div>
  );
};

export const StatusTrendChart: React.FC<StatusTrendChartProps> = ({ trends }) => {
  if (!trends || !trends.trends.length) return null;

  const chartData = trends.trends.map((t) => ({
    date: t.date.slice(5),
    total: t.total,
    ...t.statuses,
  }));

  return (
    <div className="tc-card overflow-hidden relative z-10">
      <SectionHeader
        icon={<TrendingUp className="h-4 w-4 text-[var(--accent-primary)]" />}
        title="Lead Status Progression Over Time"
        description="Evolution of effective lead statuses across active lead creation dates. Zero-creation dates are omitted."
      />

      <div className="h-[340px] w-full p-5 relative">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 6 }}>
            <defs>
              {ORDERED_STATUSES.map((s) => {
                const color = STATUS_CHART_COLORS[s] || '#5B8DEF';
                const id = `grad-${s.replace(/\s+/g, '-')}`;
                return (
                  <linearGradient key={s} id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.05} />
                  </linearGradient>
                );
              })}
            </defs>
            <CartesianGrid
              strokeDasharray="3 4"
              stroke="rgba(148, 163, 184, 0.08)"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              stroke="#718099"
              tick={{ fill: '#9BA7BC', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(148, 163, 184, 0.14)' }}
              dy={6}
            />
            <YAxis
              stroke="#718099"
              tick={{ fill: '#9BA7BC', fontSize: 10.5, fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              content={<CustomTooltip />}
              cursor={{ stroke: 'rgba(91, 141, 239, 0.35)', strokeWidth: 1 }}
              allowEscapeViewBox={{ x: false, y: false }}
              wrapperStyle={{ zIndex: 30, outline: 'none' }}
            />
            <Legend
              wrapperStyle={{
                fontSize: '11px',
                paddingTop: '14px',
                color: '#9BA7BC',
              }}
              iconType="circle"
              iconSize={7}
            />
            {ORDERED_STATUSES.map((s) => {
              const color = STATUS_CHART_COLORS[s] || '#5B8DEF';
              const id = `grad-${s.replace(/\s+/g, '-')}`;
              return (
                <Area
                  key={s}
                  type="monotone"
                  dataKey={s}
                  stackId="1"
                  stroke={color}
                  fill={`url(#${id})`}
                  strokeWidth={1.6}
                  activeDot={{ r: 3.5, strokeWidth: 0 }}
                />
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
