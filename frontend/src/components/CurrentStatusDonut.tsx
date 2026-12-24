import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { CurrentStatusDistribution } from '../types/dashboard';
import { PieChart as PieIcon, ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';
import { TOKENS, getStatusColor, getStatusSemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';

interface CurrentStatusDonutProps {
  data?: CurrentStatusDistribution;
  onStatusClick: (status: string) => void;
  isLoading?: boolean;
  isError?: boolean;
  error?: Error | null;
  isSyncing?: boolean;
  syncFailed?: boolean;
  syncErrorMessage?: string | null;
  onRetry?: () => void;
  campaignId?: string;
}

export const CurrentStatusDonut: React.FC<CurrentStatusDonutProps> = ({
  data,
  onStatusClick,
  isLoading,
  isError,
  error,
  isSyncing,
  syncFailed,
  syncErrorMessage,
  onRetry,
  campaignId,
}) => {
  if (isLoading) {
    return (
      <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#242938] p-4 flex items-center justify-center animate-pulse">
        <span className="text-xs text-[#8A8F9C] font-mono">Loading live status distribution...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#F0655B]/40 p-6 flex flex-col items-center justify-center text-center space-y-2">
        <AlertTriangle className="h-6 w-6 text-[#F0655B]" />
        <p className="text-sm font-semibold text-[#E8EAED]">Unable to load live lead data from API.</p>
        <p className="text-xs text-[#8A8F9C] font-mono max-w-md">
          {error?.message || 'Backend API is temporarily unavailable. Check server health and retry.'}
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#1A1E29] hover:bg-[#242938] border border-[#242938] text-xs font-medium text-[#E8EAED] transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        )}
      </div>
    );
  }

  if (!data || data.total_leads === 0) {
    if (isSyncing) {
      return (
        <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#5B8DEF]/30 p-6 flex flex-col items-center justify-center text-center space-y-2">
          <RefreshCw className="h-5 w-5 text-[#5B8DEF] animate-spin" />
          <p className="text-sm font-semibold text-[#E8EAED]">TeleCRM sync is currently running...</p>
          <p className="text-xs text-[#8A8F9C]">Lead status distribution will appear automatically once sync completes.</p>
        </div>
      );
    }

    if (syncFailed) {
      return (
        <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#F0655B]/40 p-6 flex flex-col items-center justify-center text-center space-y-2">
          <AlertTriangle className="h-6 w-6 text-[#F0655B]" />
          <p className="text-sm font-semibold text-[#E8EAED]">Last TeleCRM sync failed.</p>
          <p className="text-xs text-[#8A8F9C] font-mono max-w-md">
            {syncErrorMessage || 'No leads are currently stored for this campaign. Review Sync Monitor logs and retry sync.'}
          </p>
        </div>
      );
    }

    return (
      <div className="h-72 rounded-[8px] bg-[#12151D] border border-[#242938] p-6 flex flex-col items-center justify-center text-center space-y-1.5 text-[#8A8F9C] text-xs">
        <p className="text-sm font-semibold text-[#E8EAED]">No live lead data available for this campaign.</p>
        <p className="text-xs text-[#565B68]">Run &quot;Sync TeleCRM&quot; or verify the selected campaign filter.</p>
      </div>
    );
  }

  // Filter non-zero statuses for the pie chart
  const chartData = data.distribution
    .filter(item => item.count > 0)
    .map(item => ({
      name: item.status,
      value: item.count,
      percentage: item.percentage,
      color: getStatusColor(item.status),
    }));

  const liveLeads = data.data_origin_breakdown?.['LIVE_TELECRM'] || 0;
  const demoLeads = data.data_origin_breakdown?.['DEMO'] || 0;

  return (
    <div className="rounded-[8px] bg-[#12151D] border border-[#242938] overflow-hidden">
      {/* Header — 16px Padding & Hairline Bottom Border */}
      <div className="p-4 border-b border-[#242938] flex flex-wrap items-center justify-between gap-3 bg-[#12151D]">
        <div className="flex items-center gap-2">
          <h3 className="text-[13px] font-semibold text-[#E8EAED] tracking-[0.01em] uppercase flex items-center gap-1.5">
            <PieIcon className="w-3.5 h-3.5 text-[#5B8DEF]" />
            Live Status Distribution
          </h3>
          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <ShieldCheck className="w-3 h-3" />
            TELECRM CURRENT
          </span>
          <span className="text-[11px] text-[#8A8F9C] hidden md:inline">
            Direct query of current lead statuses ({data.total_leads} total)
          </span>
        </div>

        {/* Data Origin & Export button */}
        <div className="flex items-center gap-2 text-xs font-mono">
          {liveLeads > 0 && (
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              {liveLeads} LIVE
            </span>
          )}
          {demoLeads > 0 && (
            <span className={PILL_BASE_CLASSES} style={getPillStyle('negative')}>
              {demoLeads} DEMO
            </span>
          )}
          <span className="text-[11px] text-[#8A8F9C]">As of {data.data_as_of}</span>
          <ExportButton
            reportType="current-status"
            campaignId={campaignId}
            label="Export ▾"
            buttonSize="sm"
          />
        </div>
      </div>

      {/* Main Content: Donut + Two-column Legend */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Donut Chart */}
        <div className="lg:col-span-5 h-56 relative flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload;
                    return (
                      <div className="bg-[#1A1E29] border border-[#242938] rounded-[6px] p-2.5 shadow-2xl text-[11px]">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: d.color }} />
                          <span className="font-semibold text-[#E8EAED]">{d.name}</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-4 font-mono text-xs">
                          <span className="text-[#E8EAED] font-semibold tabular-nums">{d.value} leads</span>
                          <span className="text-[#5B8DEF] font-medium">{d.percentage}%</span>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={82}
                paddingAngle={2}
                dataKey="value"
                onClick={(entry) => onStatusClick(entry.name)}
                cursor="pointer"
              >
                {chartData.map((entry) => (
                  <Cell key={`cell-${entry.name}`} fill={entry.color} stroke="#12151D" strokeWidth={2} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>

          {/* Centered Donut Total */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-bold font-mono text-[#E8EAED] tracking-tight leading-none tabular-nums">
              {data.total_leads}
            </span>
            <span className="text-[10px] font-medium text-[#8A8F9C] uppercase tracking-wider mt-0.5">
              Leads
            </span>
          </div>
        </div>

        {/* Two-Column Clean Legend — 6px dot vertically centered with cap-height */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {data.distribution.map((item) => {
            const color = getStatusColor(item.status);
            const isZero = item.count === 0;

            return (
              <button
                key={item.status}
                onClick={() => onStatusClick(item.status)}
                className={`flex items-center justify-between p-2 rounded-[4px] text-left border transition-colors ${
                  isZero
                    ? 'bg-[#12151D] border-[#242938]/40 text-[#565B68]'
                    : 'bg-[#1A1E29]/50 border-[#242938] text-[#8A8F9C] hover:border-[#5B8DEF]/40 hover:bg-[#1A1E29] cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className={`text-[12px] truncate ${isZero ? 'text-[#565B68]' : 'text-[#E8EAED] font-medium'}`}>
                    {item.status}
                  </span>
                </div>

                <div className="flex items-baseline gap-2 font-mono shrink-0 text-right">
                  <span className={`text-[12px] tabular-nums font-semibold ${isZero ? 'text-[#565B68]' : 'text-[#E8EAED]'}`}>
                    {item.count}
                  </span>
                  <span className={`text-[11px] tabular-nums ${isZero ? 'text-[#565B68]' : 'text-[#8A8F9C]'}`}>
                    {item.percentage}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
