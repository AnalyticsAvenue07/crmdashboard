import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { CurrentStatusDistribution } from '../types/dashboard';
import { PieChart as PieIcon, ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { ExportButton } from './ExportButton';
import { SectionHeader, Skeleton } from './ui/Primitives';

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
      <div className="tc-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-6 w-28" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 flex justify-center">
            <Skeleton className="h-48 w-48 rounded-full" />
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full rounded-[8px]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="tc-card border-[var(--danger-border)] h-72 p-6 flex flex-col items-center justify-center text-center space-y-2.5">
        <div className="h-10 w-10 rounded-[10px] bg-[var(--danger-bg)] border border-[var(--danger-border)] flex items-center justify-center text-[var(--danger)]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
          Unable to load live lead data from API.
        </p>
        <p className="text-[12px] text-[var(--text-muted)] font-mono max-w-md">
          {error?.message || 'Backend API is temporarily unavailable. Check server health and retry.'}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="tc-btn-secondary mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer"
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
        <div className="tc-card border-[var(--accent-border)] h-72 p-6 flex flex-col items-center justify-center text-center space-y-2">
          <RefreshCw className="h-5 w-5 text-[var(--accent-primary)] animate-spin" />
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            TeleCRM sync is currently running…
          </p>
          <p className="text-[12px] text-[var(--text-muted)]">
            Lead status distribution will appear automatically once sync completes.
          </p>
        </div>
      );
    }

    if (syncFailed) {
      return (
        <div className="tc-card border-[var(--danger-border)] h-72 p-6 flex flex-col items-center justify-center text-center space-y-2">
          <AlertTriangle className="h-6 w-6 text-[var(--danger)]" />
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            Last TeleCRM sync failed.
          </p>
          <p className="text-[12px] text-[var(--text-muted)] font-mono max-w-md">
            {syncErrorMessage ||
              'No leads are currently stored for this campaign. Review Sync Monitor logs and retry sync.'}
          </p>
        </div>
      );
    }

    return (
      <div className="tc-card h-64 p-6 flex flex-col items-center justify-center text-center space-y-1.5">
        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
          No live lead data available for this campaign.
        </p>
        <p className="text-[12px] text-[var(--text-muted)]">
          Run &ldquo;Sync TeleCRM&rdquo; or verify the selected campaign filter.
        </p>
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

  const liveLeads = data.data_origin_breakdown?.['LIVE_TELECRM'] || 0;
  const demoLeads = data.data_origin_breakdown?.['DEMO'] || 0;

  return (
    <div className="tc-card overflow-hidden">
      <SectionHeader
        icon={<PieIcon className="w-4 h-4 text-[var(--accent-primary)]" />}
        title="Live Status Distribution"
        eyebrow={
          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            <ShieldCheck className="w-3 h-3" />
            TELECRM CURRENT
          </span>
        }
        description={`Direct query of current lead statuses (${data.total_leads.toLocaleString()} total)`}
        actions={
          <>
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
            <span className="text-[11px] text-[var(--text-muted)] font-mono">
              As of {data.data_as_of}
            </span>
            <ExportButton
              reportType="current-status"
              campaignId={campaignId}
              label="Export"
              buttonSize="sm"
            />
          </>
        }
      />

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Donut Chart */}
        <div className="lg:col-span-5 h-60 relative flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload;
                    return (
                      <div
                        className="bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-[9px] px-3 py-2.5 text-[11.5px]"
                        style={{ boxShadow: 'var(--shadow-modal)' }}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: d.color }}
                          />
                          <span className="font-semibold text-[var(--text-primary)]">{d.name}</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-4 font-mono">
                          <span className="text-[var(--text-primary)] font-semibold tabular-nums">
                            {d.value.toLocaleString()} leads
                          </span>
                          <span className="text-[var(--accent-primary)] font-medium">
                            {d.percentage}%
                          </span>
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
                innerRadius={62}
                outerRadius={92}
                paddingAngle={2.2}
                cornerRadius={3}
                dataKey="value"
                onClick={(entry) => onStatusClick(entry.name)}
                cursor="pointer"
              >
                {chartData.map((entry) => (
                  <Cell
                    key={`cell-${entry.name}`}
                    fill={entry.color}
                    stroke="#0F1523"
                    strokeWidth={2}
                    className="transition-opacity duration-150 hover:opacity-85"
                  />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>

          {/* Centered Donut Total */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-[28px] font-semibold font-mono text-[var(--text-primary)] tracking-[-0.03em] leading-none tabular-nums">
              {data.total_leads.toLocaleString()}
            </span>
            <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-[0.06em] mt-1">
              Total Leads
            </span>
          </div>
        </div>

        {/* Two-Column Interactive Legend */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {data.distribution.map((item) => {
            const color = getStatusColor(item.status);
            const isZero = item.count === 0;

            return (
              <button
                key={item.status}
                type="button"
                onClick={() => onStatusClick(item.status)}
                className={`group flex flex-col gap-1.5 px-3 py-2.5 rounded-[9px] text-left border transition-all cursor-pointer ${
                  isZero
                    ? 'bg-[var(--bg-inset)]/60 border-[var(--border-subtle)] text-[var(--text-disabled)] hover:border-[var(--border-default)]'
                    : 'bg-[var(--bg-secondary)]/55 border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: color, opacity: isZero ? 0.35 : 1 }}
                    />
                    <span
                      className={`text-[12px] truncate ${
                        isZero
                          ? 'text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)] font-medium group-hover:text-white'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2 font-mono shrink-0 text-right">
                    <span
                      className={`text-[12.5px] tabular-nums font-semibold ${
                        isZero ? 'text-[var(--text-disabled)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {item.count.toLocaleString()}
                    </span>
                    <span
                      className={`text-[10.5px] tabular-nums w-9 text-right ${
                        isZero ? 'text-[var(--text-disabled)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {item.percentage}%
                    </span>
                  </div>
                </div>
                <div className="h-[2.5px] w-full rounded-full bg-white/[0.05] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, item.percentage)}%`,
                      backgroundColor: color,
                      opacity: isZero ? 0 : 0.72,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
