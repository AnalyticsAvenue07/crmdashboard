import React from 'react';
import {
  UserCheck,
  CalendarCheck,
  PhoneCall,
  PhoneForwarded,
  CreditCard,
  Sparkles,
  UserX,
  Trophy,
  XCircle,
  PhoneOff,
  Leaf,
  Inbox,
} from 'lucide-react';
import { OrganicSummary } from '../types/dashboard';
import { getStatusColor, getPillStyle, PILL_BASE_CLASSES } from '../tokens';
import { hexToRgba } from '../lib/utils';

interface OrganicKpiCardsProps {
  summary?: OrganicSummary;
  onStatusClick: (status: string) => void;
}

export const OrganicKpiCards: React.FC<OrganicKpiCardsProps> = ({ summary, onStatusClick }) => {
  if (!summary) return null;

  const getStatusIcon = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes('fresh')) return Inbox;
    if (s.includes('scheduled')) return CalendarCheck;
    if (s.includes('done') || s.includes('attended')) return UserCheck;
    if (s.includes('not picked') || s.includes('rnr')) return PhoneCall;
    if (s.includes('callback') || s.includes('back')) return PhoneForwarded;
    if (s.includes('fee') || s.includes('payment')) return CreditCard;
    if (s.includes('prospect')) return Sparkles;
    if (s.includes('not interested') || s.includes('drop')) return UserX;
    if (s.includes('won')) return Trophy;
    if (s.includes('lost')) return XCircle;
    if (s.includes('wrong')) return PhoneOff;
    return Leaf;
  };

  const coreStatuses = [
    { label: 'Fresh', status: 'Fresh Leads' },
    { label: 'Pres. Scheduled', status: 'Presentation Scheduled' },
    { label: 'Pres. Done', status: 'Presentation Done' },
    { label: 'Call Not Picked', status: 'Call Not Picked' },
    { label: 'Call Back Later', status: 'Call Back Later' },
    { label: 'Fee Pending', status: 'Fee Pending' },
    { label: 'Future Prospect', status: 'Future Prospect' },
    { label: 'Not Interested', status: 'Not Interested' },
    { label: 'Won', status: 'Won' },
    { label: 'Lost', status: 'Lost' },
    { label: 'Wrong Number', status: 'Wrong Number' },
  ];

  const extraStatuses = Object.keys(summary.status_counts || {}).filter(
    (st) => !coreStatuses.some((cs) => cs.status.toLowerCase() === st.toLowerCase()),
  );

  const allStatusCards = [
    ...coreStatuses,
    ...extraStatuses.map((s) => ({ label: s, status: s })),
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
      {/* Hero Card */}
      <button
        type="button"
        onClick={() => onStatusClick('')}
        style={{
          background:
            'linear-gradient(150deg, rgba(52,211,153,0.14) 0%, rgba(15,21,35,0.96) 55%, rgba(15,21,35,0.98) 100%)',
          borderColor: 'rgba(52, 211, 153, 0.34)',
          boxShadow: 'var(--shadow-card)',
        }}
        className="relative overflow-hidden text-left p-3.5 rounded-[12px] border flex flex-col justify-between min-h-[104px] transition-all duration-150 cursor-pointer hover:-translate-y-[1px] hover:brightness-110 group"
        title="Distinct Organic Leads: COUNT(DISTINCT telecrm_lead_id) where Organic Lead is enabled"
      >
        <div
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: 'linear-gradient(90deg, #34D399 0%, #2DD4BF 100%)',
          }}
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-2 mb-3">
          <span className="text-[11.5px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
            <Leaf className="h-3.5 w-3.5 text-[var(--success)]" />
            Organic Leads
          </span>
          <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
            LIVE
          </span>
        </div>

        <div className="mt-auto space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[28px] font-semibold font-mono tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none">
              {summary.unique_organic_leads.toLocaleString()}
            </span>
            <span className="text-[10.5px] text-[var(--text-muted)] font-mono">Unique</span>
          </div>
          <div className="h-[3px] w-full rounded-full bg-white/[0.05] overflow-hidden">
            <div
              className="h-full w-full rounded-full"
              style={{ background: 'linear-gradient(90deg, #34D399, #2DD4BF)', opacity: 0.78 }}
            />
          </div>
        </div>
      </button>

      {/* Status Cards */}
      {allStatusCards.map((item) => {
        const count = summary.status_counts?.[item.status] ?? 0;
        const Icon = getStatusIcon(item.status);
        const accentHex = getStatusColor(item.status);
        const pct =
          summary.unique_organic_leads > 0
            ? (count / summary.unique_organic_leads) * 100
            : 0;

        return (
          <button
            key={item.status}
            type="button"
            onClick={() => onStatusClick(item.status)}
            className="tc-card text-left p-3.5 flex flex-col justify-between min-h-[104px] transition-all duration-150 cursor-pointer hover:-translate-y-[1px] hover:border-[var(--border-strong)] hover:brightness-110 group"
            title={`Click to view Organic Leads in '${item.status}' (${count} leads, ${pct.toFixed(1)}%)`}
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span
                className="text-[11.5px] font-medium text-[var(--text-secondary)] leading-snug truncate"
                title={item.status}
              >
                {item.label}
              </span>
              <div
                className="h-7 w-7 rounded-[7px] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                style={{
                  color: accentHex,
                  backgroundColor: hexToRgba(accentHex, 0.12),
                  border: `1px solid ${hexToRgba(accentHex, 0.25)}`,
                }}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
            </div>

            <div className="mt-auto space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`text-[24px] font-semibold font-mono tabular-nums tracking-[-0.025em] leading-none ${
                    count === 0 ? 'text-[var(--text-disabled)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {count.toLocaleString()}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div className="h-[3px] w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, pct)}%`,
                    backgroundColor: accentHex,
                    opacity: count > 0 ? 0.72 : 0,
                  }}
                />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
