import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { TrendingUp, Calendar } from 'lucide-react';
import { OrganicCohortCreatedTrendPoint } from '../types/dashboard';
import { SectionHeader } from './ui/Primitives';

interface OrganicCohortTrendChartProps {
  trend?: OrganicCohortCreatedTrendPoint[];
  onDateClick?: (dateStr: string) => void;
}

export const OrganicCohortTrendChart: React.FC<OrganicCohortTrendChartProps> = ({
  trend,
  onDateClick,
}) => {
  if (!trend || trend.length === 0) return null;

  const totalCreated = trend.reduce((sum, item) => sum + item.count, 0);

  const CustomTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const point = payload[0].payload;

    return (
      <div
        className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[9px] p-3 text-[11.5px]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-subtle)] font-mono">
          <Calendar className="h-3.5 w-3.5 text-[var(--success)]" />
          <span>
            {point.date_label} ({point.date})
          </span>
        </div>
        <div className="mt-1.5 text-[var(--success)] font-mono font-semibold tabular-nums">
          {point.count} Organic Lead{point.count === 1 ? '' : 's'} Created
        </div>
      </div>
    );
  };

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<TrendingUp className="h-4 w-4 text-[var(--success)]" />}
        title="Organic Leads Created Over Time"
        description="Cohort creation volume across active IST dates."
        actions={
          <span className="text-[11.5px] text-[var(--text-muted)] font-mono">
            Total: <strong className="text-[var(--success)]">{totalCreated}</strong>
          </span>
        }
      />

      <div className="p-5 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={trend}
            margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
            onClick={(e: any) => {
              if (e && e.activePayload && e.activePayload.length && onDateClick) {
                onDateClick(e.activePayload[0].payload.date);
              }
            }}
          >
            <defs>
              <linearGradient id="organicCreatedGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#34D399" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#34D399" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 4"
              stroke="rgba(148,163,184,0.08)"
              vertical={false}
            />
            <XAxis
              dataKey="date_label"
              stroke="#718099"
              tick={{ fontSize: 10.5, fill: '#9BA7BC', fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(148,163,184,0.14)' }}
              interval="preserveStartEnd"
            />
            <YAxis
              stroke="#718099"
              tick={{ fontSize: 10.5, fill: '#9BA7BC', fontFamily: 'JetBrains Mono, monospace' }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="count"
              stroke="#34D399"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#organicCreatedGradient)"
              activeDot={{ r: 5, fill: '#34D399', stroke: '#0F1523', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11px] text-[var(--text-muted)] font-mono flex items-center justify-between flex-wrap gap-2">
        <span>Authoritative Created On date in Asia/Kolkata (Active Dates Only)</span>
        <span>Zero-creation dates omitted</span>
      </div>
    </div>
  );
};
