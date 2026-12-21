import React from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { TrendingUp, Calendar, Leaf } from 'lucide-react';
import { OrganicCohortCreatedTrendPoint } from '../types/dashboard';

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

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const point = payload[0].payload;

    return (
      <div className="bg-[#1A1E29] border border-[#242938] rounded-[6px] shadow-2xl p-2.5 text-[11px] font-sans">
        <div className="flex items-center gap-1.5 font-bold text-[#E8EAED] pb-1 border-b border-[#242938]">
          <Calendar className="h-3 w-3 text-[#3DD68C]" />
          <span>{point.date_label} ({point.date})</span>
        </div>
        <div className="mt-1.5 text-[#3DD68C] font-mono font-semibold">
          {point.count} Organic Lead{point.count === 1 ? '' : 's'} Created
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-[8px] bg-[#12151D] border border-[#242938] overflow-hidden">
      {/* Header Bar */}
      <div className="p-4 border-b border-[#242938] flex flex-wrap items-center justify-between gap-3 bg-[#12151D]">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-3.5 w-3.5 text-[#3DD68C]" />
          <h3 className="text-[13px] font-semibold text-[#E8EAED] uppercase tracking-[0.01em]">
            ORGANIC LEADS CREATED OVER TIME
          </h3>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#8A8F9C] font-mono">
          <span>Cohort Creation Trend</span>
          <span>•</span>
          <span>Total: <strong className="text-[#3DD68C]">{totalCreated}</strong></span>
        </div>
      </div>

      {/* Area Chart Container */}
      <div className="p-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={trend}
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            onClick={(e: any) => {
              if (e && e.activePayload && e.activePayload.length && onDateClick) {
                onDateClick(e.activePayload[0].payload.date);
              }
            }}
          >
            <defs>
              <linearGradient id="organicCreatedGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3DD68C" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#3DD68C" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#242938" vertical={false} />
            <XAxis
              dataKey="date_label"
              stroke="#8A8F9C"
              tick={{ fontSize: 10, fill: '#8A8F9C' }}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              stroke="#8A8F9C"
              tick={{ fontSize: 10, fill: '#8A8F9C' }}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="count"
              stroke="#3DD68C"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#organicCreatedGradient)"
              activeDot={{ r: 5, fill: '#3DD68C', stroke: '#12151D', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="px-4 py-2 border-t border-[#242938] bg-[#0B0E14] text-[10px] text-[#8A8F9C] font-mono flex items-center justify-between">
        <span>Authoritative Created On date in Asia/Kolkata (Active Dates Only)</span>
        <span>Zero-creation dates omitted</span>
      </div>
    </div>
  );
};
