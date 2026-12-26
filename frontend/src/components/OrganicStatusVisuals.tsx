import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { OrganicStatusDistribution } from '../types/dashboard';
import { PieChart as PieIcon, BarChart2, Leaf } from 'lucide-react';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { SectionHeader, Skeleton } from './ui/Primitives';

interface OrganicStatusVisualsProps {
  data?: OrganicStatusDistribution;
  onStatusClick: (status: string) => void;
  isLoading?: boolean;
}

export const OrganicStatusVisuals: React.FC<OrganicStatusVisualsProps> = ({
  data,
  onStatusClick,
  isLoading,
}) => {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Skeleton className="h-80 rounded-[12px]" />
        <Skeleton className="h-80 rounded-[12px]" />
      </div>
    );
  }

  if (!data || data.total_leads === 0) {
    return (
      <div className="tc-card h-64 p-6 flex items-center justify-center text-[var(--text-muted)] text-[12.5px]">
        No organic lead data available.
      </div>
    );
  }

  const chartData = data.distribution
    .filter((item) => item.count > 0)
    .map((item) => ({
      name: item.status,
      value: item.count,
      percentage: item.percentage,
      color: getStatusColor(item.status),
    }));

  const CustomPieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const p = payload[0];
      return (
        <div
          className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-2 rounded-[9px] text-[11.5px]"
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: p.payload.color }}
            />
            <span>{p.name}</span>
          </div>
          <div className="text-[var(--text-secondary)] mt-1 font-mono tabular-nums">
            {p.value} leads ({p.payload.percentage}%)
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Donut */}
      <div className="tc-card overflow-hidden flex flex-col justify-between">
        <SectionHeader
          icon={<PieIcon className="w-4 h-4 text-[var(--success)]" />}
          title="Organic Current Status Distribution"
          actions={
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              <Leaf className="w-3 h-3" />
              LIVE TELECRM
            </span>
          }
        />

        <div className="p-5 flex flex-col sm:flex-row items-center justify-between gap-5 flex-1">
          <div className="w-full sm:w-1/2 h-56 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={84}
                  paddingAngle={2.5}
                  cornerRadius={3}
                  dataKey="value"
                  stroke="#0F1523"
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

            <div className="absolute flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[24px] font-semibold font-mono text-[var(--text-primary)] tabular-nums leading-none">
                {data.total_leads}
              </span>
              <span className="text-[9.5px] text-[var(--text-muted)] uppercase tracking-[0.06em] mt-1">
                Organic
              </span>
            </div>
          </div>

          <div className="w-full sm:w-1/2 flex flex-col gap-1 max-h-56 overflow-y-auto pr-1">
            {chartData.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => onStatusClick(item.name)}
                className="flex items-center justify-between p-2 rounded-[7px] hover:bg-[var(--bg-elevated)]/70 transition group text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[12px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11.5px] tabular-nums">
                  <span className="font-semibold text-[var(--text-primary)]">{item.value}</span>
                  <span className="text-[var(--text-muted)] text-[10.5px] w-9 text-right">
                    {item.percentage}%
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11px] text-[var(--text-muted)] font-mono flex items-center justify-between">
          <span>Click any segment to drill down</span>
          <span>Total: {data.total_leads} leads</span>
        </div>
      </div>

      {/* Bar Chart */}
      <div className="tc-card overflow-hidden flex flex-col justify-between">
        <SectionHeader
          icon={<BarChart2 className="w-4 h-4 text-[var(--success)]" />}
          title="Status Distribution Comparison"
          actions={
            <span className="text-[11px] text-[var(--text-muted)] font-mono">
              {chartData.length} active statuses
            </span>
          }
        />

        <div className="p-5 h-64 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 4"
                stroke="rgba(148,163,184,0.08)"
                horizontal={false}
              />
              <XAxis
                type="number"
                stroke="#718099"
                tick={{ fontSize: 10.5, fill: '#9BA7BC', fontFamily: 'JetBrains Mono, monospace' }}
                axisLine={{ stroke: 'rgba(148,163,184,0.14)' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                stroke="#718099"
                tick={{ fontSize: 11, fill: '#E2E8F0' }}
                width={132}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ fill: 'rgba(52,211,153,0.07)' }} content={<CustomPieTooltip />} />
              <Bar
                dataKey="value"
                radius={[0, 5, 5, 0]}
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

        <div className="px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11px] text-[var(--text-muted)] font-mono flex items-center justify-between">
          <span>Status volume comparison</span>
          <span>Authoritative Live TeleCRM</span>
        </div>
      </div>
    </div>
  );
};
