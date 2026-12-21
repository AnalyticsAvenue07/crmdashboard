import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { OrganicStatusDistribution } from '../types/dashboard';
import { PieChart as PieIcon, BarChart2, ShieldCheck, Leaf } from 'lucide-react';
import { TOKENS, getStatusColor, getStatusSemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';

interface OrganicStatusVisualsProps {
  data?: OrganicStatusDistribution;
  onStatusClick: (status: string) => void;
  isLoading?: boolean;
}

export const OrganicStatusVisuals: React.FC<OrganicStatusVisualsProps> = ({
  data,
  onStatusClick,
  isLoading
}) => {
  if (isLoading) {
    return (
      <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#242938] p-4 flex items-center justify-center animate-pulse">
        <span className="text-xs text-[#8A8F9C] font-mono">Loading organic status distribution...</span>
      </div>
    );
  }

  if (!data || data.total_leads === 0) {
    return (
      <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#242938] p-4 flex items-center justify-center text-[#565B68] text-xs">
        No organic lead data available.
      </div>
    );
  }

  // Active non-zero statuses for donut
  const chartData = data.distribution
    .filter(item => item.count > 0)
    .map(item => ({
      name: item.status,
      value: item.count,
      percentage: item.percentage,
      color: getStatusColor(item.status),
    }));

  const CustomPieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const p = payload[0];
      return (
        <div className="bg-[#1A1E29] border border-[#242938] p-2 rounded-[6px] shadow-xl text-xs font-mono">
          <div className="flex items-center gap-1.5 font-bold text-[#E8EAED]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.payload.color }} />
            <span>{p.name}</span>
          </div>
          <div className="text-[11px] text-[#8A8F9C] mt-1">
            {p.value} leads ({p.payload.percentage}%)
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 1. Organic Current Status Distribution Donut */}
      <div className="rounded-[8px] bg-[#12151D] border border-[#242938] overflow-hidden flex flex-col justify-between">
        <div className="p-4 border-b border-[#242938] flex items-center justify-between gap-3 bg-[#12151D]">
          <div className="flex items-center gap-2">
            <h3 className="text-[13px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase flex items-center gap-1.5">
              <PieIcon className="w-3.5 h-3.5 text-[#3DD68C]" />
              ORGANIC CURRENT STATUS DISTRIBUTION
            </h3>
          </div>
          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <Leaf className="w-3 h-3" />
            LIVE TELECRM
          </span>
        </div>

        <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:w-1/2 h-56 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="value"
                  stroke="#12151D"
                  strokeWidth={2}
                >
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.color}
                      className="cursor-pointer transition-opacity duration-150 hover:opacity-80"
                      onClick={() => onStatusClick(entry.name)}
                    />
                  ))}
                </Pie>
                <Tooltip content={<CustomPieTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            {/* Centered Donut Metric */}
            <div className="absolute flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold font-mono text-[#E8EAED] tabular-nums">
                {data.total_leads}
              </span>
              <span className="text-[9px] text-[#8A8F9C] uppercase tracking-wider font-mono">
                Organic
              </span>
            </div>
          </div>

          {/* Interactive Legend Grid */}
          <div className="w-full sm:w-1/2 flex flex-col gap-1 max-h-56 overflow-y-auto pr-1">
            {chartData.map((item) => (
              <button
                key={item.name}
                onClick={() => onStatusClick(item.name)}
                className="flex items-center justify-between p-1.5 rounded-[4px] hover:bg-[#1A1E29] transition group text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="text-xs text-[#8A8F9C] group-hover:text-[#E8EAED] truncate font-sans">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                  <span className="font-semibold text-[#E8EAED] tabular-nums">{item.value}</span>
                  <span className="text-[#565B68] text-[10px] tabular-nums w-8 text-right">{item.percentage}%</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 py-2 border-t border-[#242938] bg-[#0B0E14] text-[10px] text-[#8A8F9C] font-mono flex items-center justify-between">
          <span>Click any segment to drilldown</span>
          <span>Total: {data.total_leads} leads</span>
        </div>
      </div>

      {/* 2. Organic Status Distribution Bar Chart */}
      <div className="rounded-[8px] bg-[#12151D] border border-[#242938] overflow-hidden flex flex-col justify-between">
        <div className="p-4 border-b border-[#242938] flex items-center justify-between gap-3 bg-[#12151D]">
          <div className="flex items-center gap-2">
            <h3 className="text-[13px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase flex items-center gap-1.5">
              <BarChart2 className="w-3.5 h-3.5 text-[#3DD68C]" />
              STATUS DISTRIBUTION BAR CHART
            </h3>
          </div>
          <span className="text-[11px] text-[#8A8F9C] font-mono">
            {chartData.length} active statuses
          </span>
        </div>

        <div className="p-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#242938" horizontal={false} />
              <XAxis type="number" stroke="#8A8F9C" tick={{ fontSize: 10, fill: '#8A8F9C' }} />
              <YAxis
                type="category"
                dataKey="name"
                stroke="#8A8F9C"
                tick={{ fontSize: 10, fill: '#E8EAED' }}
                width={120}
              />
              <Tooltip content={<CustomPieTooltip />} />
              <Bar
                dataKey="value"
                radius={[0, 4, 4, 0]}
                onClick={(entry: any) => onStatusClick(entry.name)}
                className="cursor-pointer"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`bar-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="px-4 py-2 border-t border-[#242938] bg-[#0B0E14] text-[10px] text-[#8A8F9C] font-mono flex items-center justify-between">
          <span>Status volume comparison</span>
          <span>Authoritative Live TeleCRM</span>
        </div>
      </div>
    </div>
  );
};
