import React from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { StatusTrendResponse } from '../types/dashboard';
import { TOKENS, getStatusColor } from '../tokens';

interface StatusTrendChartProps {
  trends?: StatusTrendResponse;
}

// Semantic color mapping for stacked progression areas
const AREA_STATUS_COLORS: Record<string, string> = {
  'Won': '#3DD68C',
  'Presentation Done': '#2BB875',
  'Presentation Scheduled': '#5B8DEF',
  'Fresh Leads': '#4A7CE0',
  'Call Back Later': '#6C9BF2',
  'Future Prospect': '#85ACF5',
  'Fee Pending': '#E8584E',
  'Call Not Picked': '#F0655B',
  'Lost': '#D94B41',
  'Not Interested': '#B8382F',
  'Wrong Number': '#8A8F9C',
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload || !payload.length) return null;

  // Filter items with positive count and sort descending
  const activeItems = payload
    .filter((p: any) => p.value > 0)
    .sort((a: any, b: any) => (b.value || 0) - (a.value || 0));

  const total = activeItems.reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);

  return (
    <div className="bg-[#1A1E29] border border-[#242938] rounded-[6px] shadow-2xl p-2.5 max-w-[240px] text-[11px] font-sans">
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#242938] text-[11px]">
        <span className="font-semibold text-[#E8EAED]">Date: {label}</span>
        <span className="font-mono font-bold text-[#5B8DEF]">Leads Created: {total}</span>
      </div>
      <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
        {activeItems.map((item: any) => (
          <div key={item.name} className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color || item.stroke }}
              />
              <span className="text-[#8A8F9C] truncate">{item.name}</span>
            </div>
            <span className="font-mono font-medium text-[#E8EAED] tabular-nums shrink-0">
              {item.value}
            </span>
          </div>
        ))}
        {activeItems.length === 0 && (
          <span className="text-[#565B68] text-[10px]">No active leads</span>
        )}
      </div>
    </div>
  );
};

export const StatusTrendChart: React.FC<StatusTrendChartProps> = ({ trends }) => {
  if (!trends || !trends.trends.length) return null;

  // Flatten trends for Recharts
  const chartData = trends.trends.map((t) => ({
    date: t.date.slice(5), // MM-DD
    total: t.total,
    ...t.statuses,
  }));

  const statuses = Object.keys(AREA_STATUS_COLORS);

  return (
    <div className="rounded-[8px] border border-[#242938] bg-[#12151D] relative z-10 overflow-hidden">
      {/* Card Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex items-center justify-between bg-[#12151D]">
        <div>
          <h2 className="text-[13px] font-semibold text-[#E8EAED] flex items-center gap-1.5 tracking-[0.01em] uppercase">
            <TrendingUp className="h-3.5 w-3.5 text-[#5B8DEF]" />
            Lead Status Progression Over Time (Stacked)
          </h2>
          <p className="text-[11px] text-[#8A8F9C] mt-0.5">
            Evolution of effective lead statuses across active lead creation dates. Zero-creation dates are omitted.
          </p>
        </div>
      </div>

      {/* Chart Canvas with Clamped Tooltip */}
      <div className="h-80 w-full p-4 relative">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -20, bottom: 4 }}>
            <defs>
              {statuses.map((s) => (
                <linearGradient key={s} id={`grad-${s}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={AREA_STATUS_COLORS[s]} stopOpacity={0.65} />
                  <stop offset="95%" stopColor={AREA_STATUS_COLORS[s]} stopOpacity={0.08} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="2 2" stroke="#1C212E" vertical={false} />
            <XAxis
              dataKey="date"
              stroke="#565B68"
              tick={{ fill: '#8A8F9C', fontSize: 10, fontFamily: 'JetBrains Mono' }}
              tickLine={false}
              axisLine={{ stroke: '#242938' }}
            />
            <YAxis
              stroke="#565B68"
              tick={{ fill: '#8A8F9C', fontSize: 10, fontFamily: 'JetBrains Mono' }}
              tickLine={false}
              axisLine={{ stroke: '#242938' }}
            />
            {/* Clamped Tooltip within chart viewport — zero bleed to sibling cards */}
            <Tooltip
              content={<CustomTooltip />}
              allowEscapeViewBox={{ x: false, y: false }}
              wrapperStyle={{ zIndex: 30, outline: 'none' }}
            />
            <Legend
              wrapperStyle={{
                fontSize: '11px',
                paddingTop: '12px',
                color: '#8A8F9C',
              }}
              iconSize={8}
            />
            {statuses.map((s) => (
              <Area
                key={s}
                type="monotone"
                dataKey={s}
                stackId="1"
                stroke={AREA_STATUS_COLORS[s]}
                fill={`url(#grad-${s})`}
                strokeWidth={1.5}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
