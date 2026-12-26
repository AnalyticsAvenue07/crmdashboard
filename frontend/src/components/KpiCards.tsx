import React from 'react';
import {
  Users,
  UserCheck,
  CalendarCheck,
  PhoneCall,
  PhoneForwarded,
  CreditCard,
  Sparkles,
  UserX,
  HelpCircle,
  Trophy,
  XCircle,
  PhoneOff,
  Inbox,
} from 'lucide-react';
import { DashboardSummary } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { hexToRgba } from '../lib/utils';

interface KpiCardsProps {
  summary?: DashboardSummary;
  onStatusClick: (status: string) => void;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export const KpiCards: React.FC<KpiCardsProps> = ({ summary, onStatusClick }) => {
  if (!summary) return null;

  const wonCount = summary.won ?? summary.status_counts?.['Won'] ?? 0;
  const lostCount = summary.lost ?? summary.status_counts?.['Lost'] ?? 0;
  const wrongNumberCount = summary.wrong_number ?? summary.status_counts?.['Wrong Number'] ?? 0;

  const cards: Array<{
    label: string;
    count: number;
    accentHex: string;
    icon: React.ComponentType<{ className?: string }>;
    status: string;
    isHero: boolean;
    tooltip: string;
  }> = [
    {
      label: 'Unique Leads',
      count: summary.total_leads,
      accentHex: '#5B8DEF',
      icon: Users,
      status: '',
      isHero: true,
      tooltip:
        'Distinct campaign leads: COUNT(DISTINCT telecrm_lead_id). Authoritative live lead count.',
    },
    {
      label: 'Fresh',
      count: summary.fresh_leads,
      accentHex: getStatusColor('Fresh Leads'),
      icon: Inbox,
      status: 'Fresh Leads',
      isHero: false,
      tooltip: 'Leads currently in initial Fresh state.',
    },
    {
      label: 'Pres. Scheduled',
      count: summary.presentation_scheduled,
      accentHex: getStatusColor('Presentation Scheduled'),
      icon: CalendarCheck,
      status: 'Presentation Scheduled',
      isHero: false,
      tooltip: 'Leads booked for a demo/presentation.',
    },
    {
      label: 'Pres. Done',
      count: summary.presentation_done,
      accentHex: getStatusColor('Presentation Done'),
      icon: UserCheck,
      status: 'Presentation Done',
      isHero: false,
      tooltip: 'Leads who successfully completed the presentation.',
    },
    {
      label: 'Call Not Picked',
      count: summary.call_not_picked,
      accentHex: getStatusColor('Call Not Picked'),
      icon: PhoneCall,
      status: 'Call Not Picked',
      isHero: false,
      tooltip: 'Unanswered outbound calls.',
    },
    {
      label: 'Call Back',
      count: summary.call_back_later,
      accentHex: getStatusColor('Call Back Later'),
      icon: PhoneForwarded,
      status: 'Call Back Later',
      isHero: false,
      tooltip: 'Scheduled follow-up callbacks requested by lead.',
    },
    {
      label: 'Fee Pending',
      count: summary.fee_pending,
      accentHex: getStatusColor('Fee Pending'),
      icon: CreditCard,
      status: 'Fee Pending',
      isHero: false,
      tooltip: 'Qualified leads awaiting enrollment payment.',
    },
    {
      label: 'Future Prospect',
      count: summary.future_prospect,
      accentHex: getStatusColor('Future Prospect'),
      icon: Sparkles,
      status: 'Future Prospect',
      isHero: false,
      tooltip: 'Interested leads deferred for upcoming batches.',
    },
    {
      label: 'Won',
      count: wonCount,
      accentHex: getStatusColor('Won'),
      icon: Trophy,
      status: 'Won',
      isHero: false,
      tooltip: 'Successfully enrolled / won deals.',
    },
    {
      label: 'Lost',
      count: lostCount,
      accentHex: getStatusColor('Lost'),
      icon: XCircle,
      status: 'Lost',
      isHero: false,
      tooltip: 'Closed lost leads. Distinct from general Not Interested.',
    },
    {
      label: 'Wrong Number',
      count: wrongNumberCount,
      accentHex: getStatusColor('Wrong Number'),
      icon: PhoneOff,
      status: 'Wrong Number',
      isHero: false,
      tooltip: 'Invalid phone numbers or bad contact info.',
    },
    {
      label: 'Not Interested',
      count: summary.not_interested,
      accentHex: getStatusColor('Not Interested'),
      icon: UserX,
      status: 'Not Interested',
      isHero: false,
      tooltip: 'Disqualified or opted-out leads.',
    },
  ];

  const rates = [
    {
      label: 'Presentation Completion Rate',
      value: summary.presentation_completion_rate,
      description: 'Presentation Done / (Scheduled + Done)',
      color: '#34D399',
    },
    {
      label: 'Contactability Rate',
      value: summary.contactability_rate,
      description: '(Total - Call Not Picked) / Total Leads',
      color: '#5B8DEF',
    },
    {
      label: 'Fee Pending Rate',
      value: summary.fee_pending_rate,
      description: 'Fee Pending / Presentation Done',
      color: '#F0B44C',
    },
    {
      label: 'Overall Conversion Rate',
      value: summary.conversion_rate,
      description: 'Presentation Done / Total Leads',
      color: '#2DD4BF',
    },
  ];

  return (
    <div className="space-y-3 relative z-10">
      {/* 12 Canonical Status Cards — Balanced 6x2 Desktop Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
        {cards.map((c, idx) => {
          const Icon = c.icon;
          const sharePct =
            !c.isHero && summary.total_leads > 0 ? (c.count / summary.total_leads) * 100 : 0;
          const isInteractive = Boolean(c.status);

          return (
            <button
              key={c.label}
              type="button"
              onClick={() => c.status && onStatusClick(c.status)}
              disabled={!isInteractive}
              title={c.tooltip}
              style={{
                animationDelay: `${Math.min(idx * 22, 220)}ms`,
                background: c.isHero
                  ? 'linear-gradient(150deg, rgba(91,141,239,0.14) 0%, rgba(15,21,35,0.96) 55%, rgba(15,21,35,0.98) 100%)'
                  : 'linear-gradient(180deg, rgba(19,27,46,0.52) 0%, rgba(15,21,35,0.98) 100%)',
                borderColor: c.isHero
                  ? 'rgba(91, 141, 239, 0.34)'
                  : 'var(--border-default)',
                boxShadow: 'var(--shadow-card)',
              }}
              className={`group relative overflow-hidden text-left p-3.5 rounded-[12px] border flex flex-col justify-between min-h-[104px] transition-all duration-150 tc-slide-up ${
                isInteractive
                  ? 'cursor-pointer hover:-translate-y-[1px] hover:border-[var(--border-strong)] hover:brightness-110'
                  : 'cursor-default'
              }`}
            >
              {/* Top subtle hairline accent on Hero */}
              {c.isHero && (
                <div
                  className="absolute inset-x-0 top-0 h-[2px]"
                  style={{
                    background: 'linear-gradient(90deg, #5B8DEF 0%, #7C83FD 55%, #34D399 100%)',
                  }}
                  aria-hidden="true"
                />
              )}

              <div className="flex items-start justify-between gap-2 mb-3">
                <span className="text-[11.5px] font-medium text-[var(--text-secondary)] leading-snug">
                  {c.label}
                </span>
                <div
                  className="h-7 w-7 rounded-[7px] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105"
                  style={{
                    color: c.accentHex,
                    backgroundColor: hexToRgba(c.accentHex, 0.12),
                    border: `1px solid ${hexToRgba(c.accentHex, 0.25)}`,
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </div>

              <div className="mt-auto space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[28px] font-semibold font-mono text-[var(--text-primary)] tracking-[-0.03em] leading-none tabular-nums">
                    {c.count.toLocaleString()}
                  </span>
                  {c.isHero ? (
                    <div className="flex items-center gap-1">
                      <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
                        LIVE
                      </span>
                      {summary.data_origin_breakdown?.['DEMO'] ? (
                        <span className={PILL_BASE_CLASSES} style={getPillStyle('negative')}>
                          DEMO
                        </span>
                      ) : null}
                    </div>
                  ) : summary.total_leads > 0 ? (
                    <span className="text-[11px] text-[var(--text-muted)] font-mono font-medium tabular-nums">
                      {Math.round(sharePct)}%
                    </span>
                  ) : null}
                </div>

                {/* Subtle proportion bar derived strictly from count / total_leads */}
                <div className="h-[3px] w-full rounded-full bg-white/[0.05] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${c.isHero ? 100 : clampPct(sharePct)}%`,
                      background: c.isHero
                        ? 'linear-gradient(90deg, #5B8DEF, #7C83FD)'
                        : c.accentHex,
                      opacity: c.isHero ? 0.75 : c.count > 0 ? 0.75 : 0,
                    }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4 Analytics Rate Cards with Visual Progress Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {rates.map((r, idx) => (
          <div
            key={r.label}
            className="tc-card p-4 flex flex-col justify-between gap-3 hover:border-[var(--border-strong)] transition-colors tc-slide-up"
            style={{ animationDelay: `${180 + idx * 35}ms` }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
                  <span className="truncate">{r.label}</span>
                  <span title={r.description} className="cursor-help shrink-0">
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate" title={r.description}>
                  {r.description}
                </p>
              </div>
              <span
                className="text-[22px] font-semibold font-mono tracking-[-0.02em] tabular-nums shrink-0 leading-none"
                style={{ color: r.color }}
              >
                {r.value}%
              </span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${clampPct(Number(r.value))}%`,
                  background: `linear-gradient(90deg, ${hexToRgba(r.color, 0.72)}, ${r.color})`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
