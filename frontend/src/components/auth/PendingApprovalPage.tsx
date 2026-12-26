import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandMark } from '../ui/BrandMark';

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export const PendingApprovalPage: React.FC = () => {
  const { user, logout, refreshUser } = useAuth();
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await refreshUser();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex items-center justify-center p-6 relative overflow-hidden tc-ambient-hero">
      <div className="absolute inset-0 tc-grid-bg opacity-45 pointer-events-none" aria-hidden="true" />

      <div className="w-full max-w-[460px] relative z-10 space-y-5 tc-slide-up">
        <div className="flex items-center justify-center gap-2.5">
          <BrandMark size="md" />
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            TeleCRM Intelligence
          </span>
        </div>

        <div
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-[14px] p-8 text-center space-y-6"
          style={{ boxShadow: 'var(--shadow-modal)' }}
        >
          <div className="mx-auto h-14 w-14 rounded-full bg-[var(--warning-bg)] border border-[var(--warning-border)] flex items-center justify-center text-[var(--warning)]">
            <Clock className="h-7 w-7" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[5px] bg-[var(--warning-bg)] border border-[var(--warning-border)] text-[10.5px] font-mono font-semibold text-[var(--warning)] tracking-wider uppercase">
              <ShieldAlert className="h-3 w-3" />
              Pending Approval
            </span>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Access pending review
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Your account has been created successfully. Access is pending approval from the Super
              Admin. You will be able to access the CRM workspace once a role is assigned.
            </p>
          </div>

          {user && (
            <div className="p-4 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-left space-y-2.5 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Full name</span>
                <span className="text-[var(--text-primary)] font-medium truncate">
                  {user.full_name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Email</span>
                <span className="text-[var(--text-primary)] font-mono text-[12px] truncate">
                  {user.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Account status</span>
                <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-mono font-semibold bg-[var(--warning-bg)] border border-[var(--warning-border)] text-[var(--warning)]">
                  {user.account_status}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Assigned role</span>
                <span className="text-[var(--text-muted)] font-mono text-[12px]">
                  {user.role || 'Unassigned'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Registered</span>
                <span className="text-[var(--text-secondary)] font-mono text-[11.5px]">
                  {formatDate(user.created_at)}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking}
              className="tc-btn-secondary flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-[13px] font-medium cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Check status
            </button>
            <button
              type="button"
              onClick={logout}
              className="tc-btn-primary flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-[13px] font-semibold cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
