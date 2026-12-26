import React from 'react';
import { ShieldCheck, Lock, FileCheck2 } from 'lucide-react';
import { BrandMark } from '../ui/BrandMark';

interface AuthVisualPanelProps {
  badge?: string;
  headline?: string;
  subtitle?: string;
}

export const AuthVisualPanel: React.FC<AuthVisualPanelProps> = ({
  badge = 'Role-Based Access Control',
  headline = 'Unified CRM intelligence with granular security.',
  subtitle = 'Monitor campaign cohorts, assignee performance, organic lead conversions, and multi-channel outreach from a single audited workspace.',
}) => {
  return (
    <div className="hidden lg:flex lg:w-[49%] relative flex-col justify-between p-12 border-r border-[var(--border-subtle)] overflow-hidden bg-[#080C17]">
      {/* Layered subtle lighting & architectural grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        aria-hidden="true"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 75% 55% at 22% 18%, rgba(91, 141, 239, 0.16), transparent 65%), radial-gradient(ellipse 60% 55% at 82% 88%, rgba(124, 131, 253, 0.13), transparent 65%), radial-gradient(ellipse 40% 40% at 65% 45%, rgba(52, 211, 153, 0.06), transparent 65%)',
        }}
      />
      <div className="absolute inset-0 tc-grid-bg opacity-70 pointer-events-none" aria-hidden="true" />
      <div
        className="absolute inset-x-0 bottom-0 h-56 pointer-events-none"
        style={{ background: 'linear-gradient(to top, #080C17 10%, transparent)' }}
        aria-hidden="true"
      />

      {/* Brand Header */}
      <div className="relative z-10 flex items-center gap-3">
        <BrandMark size="lg" />
        <div>
          <p className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            TeleCRM Intelligence
          </p>
          <p className="text-[11.5px] text-[var(--text-muted)]">
            Enterprise Campaign &amp; Lead Operations
          </p>
        </div>
      </div>

      {/* Central Abstract Analytics Motif + Positioning */}
      <div className="relative z-10 max-w-[460px] space-y-8">
        {/* Abstract decorative UI canvas (strictly non-data artwork) */}
        <div
          className="relative rounded-[16px] border border-white/[0.08] bg-[#0D1322]/85 p-5 shadow-2xl tc-float-slow overflow-hidden"
          style={{
            boxShadow:
              '0 1px 0 rgba(255,255,255,0.06) inset, 0 28px 60px -24px rgba(0,0,0,0.8), 0 0 0 1px rgba(91,141,239,0.1)',
          }}
          aria-hidden="true"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-500/40" />
              <span className="h-2 w-2 rounded-full bg-slate-500/40" />
              <span className="h-2 w-2 rounded-full bg-slate-500/40" />
            </div>
            <div className="h-2 w-20 rounded-full bg-[var(--accent-primary)]/25" />
          </div>

          {/* Skeleton KPI tiles */}
          <div className="grid grid-cols-3 gap-2.5 mb-4">
            <div className="rounded-[9px] bg-white/[0.03] border border-white/[0.06] p-3 space-y-2">
              <div className="h-1.5 w-10 rounded-full bg-slate-400/25" />
              <div className="h-3.5 w-14 rounded bg-[#5B8DEF]/40" />
              <div className="h-1 w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div className="h-full w-3/4 rounded-full bg-[#5B8DEF]/70" />
              </div>
            </div>
            <div className="rounded-[9px] bg-white/[0.03] border border-white/[0.06] p-3 space-y-2">
              <div className="h-1.5 w-12 rounded-full bg-slate-400/25" />
              <div className="h-3.5 w-11 rounded bg-[#34D399]/35" />
              <div className="h-1 w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-[#34D399]/70" />
              </div>
            </div>
            <div className="rounded-[9px] bg-white/[0.03] border border-white/[0.06] p-3 space-y-2">
              <div className="h-1.5 w-9 rounded-full bg-slate-400/25" />
              <div className="h-3.5 w-12 rounded bg-[#7C83FD]/35" />
              <div className="h-1 w-full rounded-full bg-white/[0.05] overflow-hidden">
                <div className="h-full w-1/2 rounded-full bg-[#7C83FD]/70" />
              </div>
            </div>
          </div>

          {/* Abstract sparkline curve */}
          <svg viewBox="0 0 380 86" fill="none" className="w-full h-[76px]">
            <defs>
              <linearGradient id="auth-curve-fill" x1="0" y1="0" x2="0" y2="86" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#5B8DEF" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#5B8DEF" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="auth-curve-stroke" x1="0" y1="0" x2="380" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#5B8DEF" />
                <stop offset="55%" stopColor="#7C83FD" />
                <stop offset="100%" stopColor="#34D399" />
              </linearGradient>
            </defs>
            <path d="M0 24H380M0 48H380M0 72H380" stroke="rgba(148,163,184,0.08)" strokeDasharray="3 4" />
            <path
              d="M0 68 C45 64, 65 44, 112 46 C158 48, 178 26, 224 28 C270 30, 300 18, 340 16 C358 15, 370 12, 380 10 L380 86 L0 86 Z"
              fill="url(#auth-curve-fill)"
            />
            <path
              d="M0 68 C45 64, 65 44, 112 46 C158 48, 178 26, 224 28 C270 30, 300 18, 340 16 C358 15, 370 12, 380 10"
              stroke="url(#auth-curve-stroke)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="224" cy="28" r="3.5" fill="#0D1322" stroke="#7C83FD" strokeWidth="2" />
            <circle cx="340" cy="16" r="3.5" fill="#0D1322" stroke="#34D399" strokeWidth="2" />
          </svg>

          {/* Subtle matrix strip */}
          <div className="mt-3 pt-3 border-t border-white/[0.06] grid grid-cols-6 gap-1.5">
            {[0.12, 0.25, 0.42, 0.18, 0.6, 0.34, 0.3, 0.14, 0.52, 0.38, 0.22, 0.72].map((op, idx) => (
              <div
                key={idx}
                className="h-3 rounded-[3px]"
                style={{
                  backgroundColor:
                    idx % 5 === 4
                      ? `rgba(52, 211, 153, ${op * 0.65})`
                      : `rgba(91, 141, 239, ${op * 0.65})`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Copy */}
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[11px] font-medium text-[#8BB3FA]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            {badge}
          </div>
          <h1 className="text-[31px] font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--text-primary)]">
            {headline}
          </h1>
          <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
            {subtitle}
          </p>
        </div>

        {/* Truthful Security Highlights */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: ShieldCheck, label: 'Approval Gate', value: 'Super Admin' },
            { icon: Lock, label: 'Session Auth', value: 'HttpOnly + CSRF' },
            { icon: FileCheck2, label: 'Audit Trail', value: 'Fully Logged' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="p-3 rounded-[10px] bg-[var(--bg-card)]/80 border border-[var(--border-default)]"
              >
                <Icon className="h-3.5 w-3.5 text-[var(--accent-primary)] mb-2" />
                <span className="text-[10.5px] text-[var(--text-muted)] block">{item.label}</span>
                <span className="text-[12px] font-semibold text-[var(--text-primary)] mt-0.5 block">
                  {item.value}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <p className="relative z-10 text-[11.5px] text-[var(--text-muted)] font-mono">
        Analytics Avenue · Secure CRM Platform · Asia/Kolkata (IST)
      </p>
    </div>
  );
};
