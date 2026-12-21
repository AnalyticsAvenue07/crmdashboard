import React from 'react';
import { 
  Users, UserCheck, CalendarCheck, PhoneCall, PhoneForwarded, 
  CreditCard, Sparkles, UserX, HelpCircle, Trophy, XCircle, PhoneOff
} from 'lucide-react';
import { DashboardSummary } from '../types/dashboard';
import { TOKENS, SemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';

interface KpiCardsProps {
  summary?: DashboardSummary;
  onStatusClick: (status: string) => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({ summary, onStatusClick }) => {
  if (!summary) return null;

  const wonCount = summary.won ?? summary.status_counts?.['Won'] ?? 0;
  const lostCount = summary.lost ?? summary.status_counts?.['Lost'] ?? 0;
  const wrongNumberCount = summary.wrong_number ?? summary.status_counts?.['Wrong Number'] ?? 0;

  const cards: Array<{
    label: string;
    count: number;
    semantic: SemanticType;
    icon: React.ComponentType<{ className?: string }>;
    status: string;
    isHero: boolean;
    tooltip: string;
  }> = [
    {
      label: 'Unique Leads',
      count: summary.total_leads,
      semantic: 'neutral',
      icon: Users,
      status: '',
      isHero: true,
      tooltip: 'Distinct campaign leads: COUNT(DISTINCT telecrm_lead_id). Authoritative live lead count.',
    },
    {
      label: 'Fresh',
      count: summary.fresh_leads,
      semantic: 'neutral',
      icon: Sparkles,
      status: 'Fresh Leads',
      isHero: false,
      tooltip: 'Leads currently in initial Fresh state.',
    },
    {
      label: 'Pres. Scheduled',
      count: summary.presentation_scheduled,
      semantic: 'neutral',
      icon: CalendarCheck,
      status: 'Presentation Scheduled',
      isHero: false,
      tooltip: 'Leads booked for a demo/presentation.',
    },
    {
      label: 'Pres. Done',
      count: summary.presentation_done,
      semantic: 'positive',
      icon: UserCheck,
      status: 'Presentation Done',
      isHero: false,
      tooltip: 'Leads who successfully completed the presentation.',
    },
    {
      label: 'Call Not Picked',
      count: summary.call_not_picked,
      semantic: 'negative',
      icon: PhoneCall,
      status: 'Call Not Picked',
      isHero: false,
      tooltip: 'Unanswered outbound calls.',
    },
    {
      label: 'Call Back',
      count: summary.call_back_later,
      semantic: 'neutral',
      icon: PhoneForwarded,
      status: 'Call Back Later',
      isHero: false,
      tooltip: 'Scheduled follow-up callbacks requested by lead.',
    },
    {
      label: 'Fee Pending',
      count: summary.fee_pending,
      semantic: 'negative',
      icon: CreditCard,
      status: 'Fee Pending',
      isHero: false,
      tooltip: 'Qualified leads awaiting enrollment payment.',
    },
    {
      label: 'Future Prospect',
      count: summary.future_prospect,
      semantic: 'neutral',
      icon: Sparkles,
      status: 'Future Prospect',
      isHero: false,
      tooltip: 'Interested leads deferred for upcoming batches.',
    },
    {
      label: 'Won',
      count: wonCount,
      semantic: 'positive',
      icon: Trophy,
      status: 'Won',
      isHero: false,
      tooltip: 'Successfully enrolled / won deals.',
    },
    {
      label: 'Lost',
      count: lostCount,
      semantic: 'negative',
      icon: XCircle,
      status: 'Lost',
      isHero: false,
      tooltip: 'Closed lost leads. Distinct from general Not Interested.',
    },
    {
      label: 'Wrong Number',
      count: wrongNumberCount,
      semantic: 'muted',
      icon: PhoneOff,
      status: 'Wrong Number',
      isHero: false,
      tooltip: 'Invalid phone numbers or bad contact info.',
    },
    {
      label: 'Not Interested',
      count: summary.not_interested,
      semantic: 'negative',
      icon: UserX,
      status: 'Not Interested',
      isHero: false,
      tooltip: 'Disqualified or opted-out leads.',
    },
  ];

  const rates = [
    {
      label: 'Presentation Completion Rate',
      rate: `${summary.presentation_completion_rate}%`,
      description: 'Presentation Done / (Scheduled + Done)',
      semantic: 'positive' as const,
    },
    {
      label: 'Contactability Rate',
      rate: `${summary.contactability_rate}%`,
      description: '(Total - Call Not Picked) / Total Leads',
      semantic: 'neutral' as const,
    },
    {
      label: 'Fee Pending Rate',
      rate: `${summary.fee_pending_rate}%`,
      description: 'Fee Pending / Presentation Done',
      semantic: 'negative' as const,
    },
    {
      label: 'Overall Conversion Rate',
      rate: `${summary.conversion_rate}%`,
      description: 'Presentation Done / Total Leads',
      semantic: 'positive' as const,
    },
  ];

  return (
    <div className="space-y-3 relative z-10">
      {/* 12 Canonical Status Cards — Strict Equal Width Grid without Ellipsis */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2">
        {cards.map((c) => {
          const Icon = c.icon;
          const semanticColor = TOKENS.colors.semantic[c.semantic];
          return (
            <div
              key={c.label}
              onClick={() => c.status && onStatusClick(c.status)}
              className="p-3 rounded-[6px] bg-[#12151D] hover:bg-[#1A1E29] border border-[#242938] hover:border-[#5B8DEF]/40 transition-colors duration-150 cursor-pointer flex flex-col justify-between shadow-none relative min-h-[96px]"
              title={c.tooltip}
            >
              <div className="flex items-start justify-between gap-1.5 mb-2">
                <span className="text-[11px] font-medium text-[#8A8F9C] uppercase tracking-[0.04em] leading-snug break-words">
                  {c.label}
                </span>
                <div
                  className="p-1 rounded-[4px] shrink-0"
                  style={{
                    color: semanticColor.color,
                    backgroundColor: semanticColor.bg,
                    border: `1px solid ${semanticColor.border}`,
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </div>

              <div className="flex items-baseline justify-between mt-auto">
                <span className="text-[28px] font-semibold font-mono text-[#E8EAED] tracking-tight leading-none">
                  {c.count}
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
                  <span className="text-[11px] text-[#8A8F9C] font-mono font-medium">
                    {Math.round((c.count / summary.total_leads) * 100)}%
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* 4 Conversion & Health Rates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {rates.map((r) => (
          <div
            key={r.label}
            className="p-3 rounded-[6px] bg-[#12151D] border border-[#242938] flex items-center justify-between"
          >
            <div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#E8EAED]">
                <span>{r.label}</span>
                <span title={r.description} className="cursor-help">
                  <HelpCircle className="h-3 w-3 text-[#8A8F9C]" />
                </span>
              </div>
              <p className="text-[11px] font-normal text-[#8A8F9C] mt-0.5">{r.description}</p>
            </div>
            <span
              className="text-xl font-semibold font-mono ml-3"
              style={{ color: TOKENS.colors.semantic[r.semantic].color }}
            >
              {r.rate}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
