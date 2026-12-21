import React from 'react';
import { 
  Users, UserCheck, CalendarCheck, PhoneCall, PhoneForwarded, 
  CreditCard, Sparkles, UserX, HelpCircle, Trophy, XCircle, PhoneOff, Leaf
} from 'lucide-react';
import { OrganicSummary } from '../types/dashboard';
import { TOKENS, SemanticType, getPillStyle, PILL_BASE_CLASSES } from '../tokens';

interface OrganicKpiCardsProps {
  summary?: OrganicSummary;
  onStatusClick: (status: string) => void;
}

export const OrganicKpiCards: React.FC<OrganicKpiCardsProps> = ({ summary, onStatusClick }) => {
  if (!summary) return null;

  const getStatusIcon = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes('fresh')) return Sparkles;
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

  const getSemantic = (status: string): SemanticType => {
    const s = status.toLowerCase();
    if (s.includes('won') || s.includes('done')) return 'positive';
    if (s.includes('not interested') || s.includes('lost') || s.includes('not picked') || s.includes('fee') || s.includes('wrong')) return 'negative';
    return 'neutral';
  };

  // Base list of core organic cards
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

  // Dynamic extra statuses
  const extraStatuses = Object.keys(summary.status_counts || {}).filter(
    (st) => !coreStatuses.some((cs) => cs.status.toLowerCase() === st.toLowerCase())
  );

  return (
    <div className="space-y-3">
      {/* 2-tier Grid: Hero Card + Responsive Status Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12 gap-2.5">
        {/* Hero Card: Total Unique Organic Leads */}
        <div
          onClick={() => onStatusClick('')}
          className="col-span-2 sm:col-span-3 md:col-span-4 lg:col-span-2 xl:col-span-2 rounded-[8px] p-3 border border-[#242938] bg-[#12151D] hover:bg-[#1A1E29] transition duration-150 cursor-pointer flex flex-col justify-between group relative overflow-hidden"
          title="Distinct Organic Leads: COUNT(DISTINCT telecrm_lead_id) where Organic Lead is enabled"
        >
          <div className="absolute top-0 right-0 w-24 h-24 bg-[#3DD68C]/5 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between gap-1.5 mb-1.5">
            <span className="text-[11px] font-semibold text-[#8A8F9C] tracking-[0.02em] uppercase truncate flex items-center gap-1.5">
              <Leaf className="h-3 w-3 text-[#3DD68C]" />
              Organic Leads
            </span>
            <span className={PILL_BASE_CLASSES} style={getPillStyle('positive')}>
              LIVE
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mt-auto">
            <span className="text-2xl font-bold font-mono tracking-tight text-[#E8EAED] group-hover:text-white tabular-nums">
              {summary.unique_organic_leads}
            </span>
            <span className="text-[10px] text-[#8A8F9C] font-mono">100% Unique</span>
          </div>
        </div>

        {/* Core Status Cards */}
        {coreStatuses.map((item) => {
          const count = summary.status_counts?.[item.status] ?? 0;
          const semantic = getSemantic(item.status);
          const Icon = getStatusIcon(item.status);
          const pct = summary.unique_organic_leads > 0 ? ((count / summary.unique_organic_leads) * 100).toFixed(1) : '0.0';

          return (
            <div
              key={item.status}
              onClick={() => onStatusClick(item.status)}
              className="col-span-1 rounded-[8px] p-2.5 border border-[#242938] bg-[#12151D] hover:bg-[#1A1E29] transition duration-150 cursor-pointer flex flex-col justify-between group select-none"
              title={`Click to view Organic Leads in '${item.status}' (${count} leads, ${pct}%)`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] font-medium text-[#8A8F9C] truncate" title={item.status}>
                  {item.label}
                </span>
                <Icon className="h-3 w-3 text-[#8A8F9C] shrink-0 group-hover:text-[#E8EAED] transition" />
              </div>

              <div className="flex items-baseline justify-between gap-1 mt-auto">
                <span
                  className={`text-base font-bold font-mono tabular-nums tracking-tight ${
                    count === 0 ? 'text-[#565B68]' : 'text-[#E8EAED] group-hover:text-white'
                  }`}
                >
                  {count}
                </span>
                <span className="text-[9px] text-[#565B68] font-mono tabular-nums">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}

        {/* Dynamic Extra Status Cards */}
        {extraStatuses.map((statusName) => {
          const count = summary.status_counts?.[statusName] ?? 0;
          const semantic = getSemantic(statusName);
          const Icon = getStatusIcon(statusName);
          const pct = summary.unique_organic_leads > 0 ? ((count / summary.unique_organic_leads) * 100).toFixed(1) : '0.0';

          return (
            <div
              key={statusName}
              onClick={() => onStatusClick(statusName)}
              className="col-span-1 rounded-[8px] p-2.5 border border-[#242938] bg-[#12151D] hover:bg-[#1A1E29] transition duration-150 cursor-pointer flex flex-col justify-between group select-none"
              title={`Dynamic status '${statusName}': ${count} leads (${pct}%)`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] font-medium text-[#8A8F9C] truncate" title={statusName}>
                  {statusName}
                </span>
                <Icon className="h-3 w-3 text-[#8A8F9C] shrink-0" />
              </div>
              <div className="flex items-baseline justify-between gap-1 mt-auto">
                <span className="text-base font-bold font-mono tabular-nums tracking-tight text-[#E8EAED]">
                  {count}
                </span>
                <span className="text-[9px] text-[#565B68] font-mono tabular-nums">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
