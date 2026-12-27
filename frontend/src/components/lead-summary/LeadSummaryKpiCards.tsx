import React from 'react';
import {
  Users,
  ShieldCheck,
  Sparkles,
  CalendarClock,
  CheckCircle2,
  Wallet,
  Trophy,
  XCircle,
  Clock,
  Info,
} from 'lucide-react';
import { LeadSummaryStats } from '../../types/leadSummary';
import { Skeleton } from '../ui/Primitives';

interface LeadSummaryKpiCardsProps {
  stats?: LeadSummaryStats;
  isLoading: boolean;
  onStatusClick?: (status: string) => void;
  onCompletenessClick?: (completeness: string) => void;
}

export const LeadSummaryKpiCards: React.FC<LeadSummaryKpiCardsProps> = ({
  stats,
  isLoading,
  onStatusClick,
  onCompletenessClick,
}) => {
  if (isLoading && !stats) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[88px] rounded-[12px]" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-[98px] rounded-[12px]" />
          ))}
        </div>
      </div>
    );
  }

  const stageCards = [
    {
      label: 'Total Leads',
      value: stats?.total_leads ?? 0,
      sub: `${stats?.campaigns_covered ?? 0} campaigns`,
      color: '#5B8DEF',
      icon: Users,
      onClick: () => onStatusClick?.('all'),
    },
    {
      label: 'Verified History',
      value: stats?.verified_timeline_leads ?? 0,
      sub: `${stats?.coverage_percentage ?? 0}% complete`,
      color: '#2DD4BF',
      icon: ShieldCheck,
      onClick: () => onCompletenessClick?.('VERIFIED_WITH_EVENTS'),
    },
    {
      label: 'Fresh Leads',
      value: stats?.fresh_leads ?? 0,
      sub: 'Initial stage',
      color: '#7C83FD',
      icon: Sparkles,
      onClick: () => onStatusClick?.('Fresh Leads'),
    },
    {
      label: 'Pres. Scheduled',
      value: stats?.presentation_scheduled ?? 0,
      sub: 'Current status',
      color: '#60A5FA',
      icon: CalendarClock,
      onClick: () => onStatusClick?.('Presentation Scheduled'),
    },
    {
      label: 'Pres. Done',
      value: stats?.presentation_done ?? 0,
      sub: 'Current status',
      color: '#2DD4BF',
      icon: CheckCircle2,
      onClick: () => onStatusClick?.('Presentation Done'),
    },
    {
      label: 'Fee Pending',
      value: stats?.fee_pending ?? 0,
      sub: 'Current status',
      color: '#F0B44C',
      icon: Wallet,
      onClick: () => onStatusClick?.('Fee Pending'),
    },
    {
      label: 'Won',
      value: stats?.won ?? 0,
      sub: 'Converted',
      color: '#34D399',
      icon: Trophy,
      onClick: () => onStatusClick?.('Won'),
    },
    {
      label: 'Lost',
      value: stats?.lost ?? 0,
      sub: 'Closed lost',
      color: '#F16D6D',
      icon: XCircle,
      onClick: () => onStatusClick?.('Lost'),
    },
  ];

  const durList = stats?.duration_aggregates ?? [];

  return (
    <div className="space-y-3">
      {/* Row 1: Volume & Stage Snapshot */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {stageCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="tc-card p-3.5 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)]/80 cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10.5px] font-medium text-[var(--text-muted)] uppercase tracking-[0.04em] truncate">
                  {card.label}
                </span>
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-80 group-hover:opacity-100" style={{ color: card.color }} />
              </div>
              <div
                className="text-[22px] font-semibold font-mono tabular-nums mt-2 leading-none"
                style={{ color: 'var(--text-primary)' }}
              >
                {card.value.toLocaleString()}
              </div>
              <span className="text-[10.5px] font-mono text-[var(--text-muted)] mt-1.5 block truncate">
                {card.sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 2: Average & Median Elapsed Durations */}
      {durList.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {durList.map((d) => {
            const hasData = d.sample_size > 0 && d.average_days !== null && d.average_days !== undefined;
            const shortLabel = d.label
              .replace('Presentation Scheduled', 'Pres. Sched.')
              .replace('Presentation Done', 'Pres. Done')
              .replace('Lead Created', 'Created');
            return (
              <div
                key={d.metric_key}
                className="tc-card p-3 flex flex-col justify-between gap-2"
                title={
                  hasData
                    ? `${d.label}\nAverage: ${d.average_display}\nMedian: ${d.median_display}\nSample size: n=${d.sample_size} leads with verified chronological transition timestamps (missing/invalid durations excluded).`
                    : `${d.label}\nNo verified chronological transition pairs available for the current filter.`
                }
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="text-[10.5px] font-medium text-[var(--text-secondary)] leading-snug">
                    {shortLabel}
                  </span>
                  <Info className="h-3 w-3 text-[var(--text-muted)] shrink-0 mt-0.5" />
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[18px] font-semibold font-mono tabular-nums text-[var(--text-primary)] leading-none">
                      {hasData ? `${d.average_days!.toFixed(1)}d` : '—'}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">avg</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-2.5 w-2.5" />
                      Med: {hasData && d.median_days !== null && d.median_days !== undefined ? `${d.median_days.toFixed(1)}d` : '—'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--bg-elevated)] text-[var(--text-secondary)] tabular-nums">
                      n={d.sample_size}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
