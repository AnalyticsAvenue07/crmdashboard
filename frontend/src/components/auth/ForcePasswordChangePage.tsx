import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  Circle,
  AlertCircle,
  Loader2,
  LogOut,
  X,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface ForcePasswordChangePageProps {
  /** When used inside a modal for voluntary password change */
  isModal?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
}

export const ForcePasswordChangePage: React.FC<ForcePasswordChangePageProps> = ({
  isModal = false,
  onClose,
  onSuccess,
}) => {
  const { user, changePassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Close voluntary modal on Escape
  useEffect(() => {
    if (!isModal || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModal, onClose, isSubmitting]);

  const rules = useMemo(
    () => [
      { label: 'At least 8 characters', met: newPassword.length >= 8 },
      { label: 'One uppercase letter', met: /[A-Z]/.test(newPassword) },
      { label: 'One lowercase letter', met: /[a-z]/.test(newPassword) },
      { label: 'One number', met: /\d/.test(newPassword) },
      { label: 'One special character', met: /[^A-Za-z0-9\s]/.test(newPassword) },
    ],
    [newPassword],
  );
  const metCount = rules.filter((r) => r.met).length;
  const allMet = metCount === rules.length;

  const strengthColor =
    metCount <= 1
      ? 'var(--danger)'
      : metCount <= 3
      ? 'var(--warning)'
      : metCount === 4
      ? 'var(--info)'
      : 'var(--success)';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError('Current password is required.');
      return;
    }
    if (!allMet) {
      setError('Please meet all new password strength requirements.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setIsSubmitting(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const card = (
    <div
      role="dialog"
      aria-modal={isModal ? 'true' : undefined}
      aria-label={isModal ? 'Change password' : 'Update temporary password'}
      className="w-full max-w-[440px] bg-[var(--bg-card)] border border-[var(--border-default)] rounded-[14px] p-7 relative z-10 space-y-5 tc-scale-in"
      style={{ boxShadow: 'var(--shadow-modal)' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[10px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              {isModal ? 'Change password' : 'Update temporary password'}
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)] font-mono truncate max-w-[260px]">
              {user?.email}
            </p>
          </div>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-[7px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-default)] transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!isModal && (
        <div className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--warning-bg)] border border-[var(--warning-border)] text-[12px] text-[var(--warning)] leading-relaxed">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            For security, you must replace your temporary initial password before accessing the
            TeleCRM dashboard.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[12px] text-[var(--danger)] tc-fade-in"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="cp-current"
            className="block text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Current password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
            <input
              id="cp-current"
              type={showCurrent ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="tc-input w-full pl-9 pr-10 py-2.5 text-[13.5px]"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((p) => !p)}
              aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cp-new"
            className="block text-[12px] font-medium text-[var(--text-secondary)]"
          >
            New password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
            <input
              id="cp-new"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Create a strong password"
              className="tc-input w-full pl-9 pr-10 py-2.5 text-[13.5px]"
            />
            <button
              type="button"
              onClick={() => setShowNew((p) => !p)}
              aria-label={showNew ? 'Hide new password' : 'Show new password'}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {newPassword.length > 0 && (
            <div className="flex gap-1 pt-1" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((step) => (
                <div
                  key={step}
                  className="h-1 flex-1 rounded-full transition-colors duration-200"
                  style={{
                    backgroundColor: step <= metCount ? strengthColor : 'rgba(148,163,184,0.14)',
                  }}
                />
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
            {rules.map((r) => (
              <div
                key={r.label}
                className={`flex items-center gap-1.5 text-[11.5px] transition-colors ${
                  r.met ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {r.met ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{r.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cp-confirm"
            className="block text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Confirm new password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
            <input
              id="cp-confirm"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="tc-input w-full pl-9 pr-3.5 py-2.5 text-[13.5px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="tc-btn-primary w-full flex items-center justify-center gap-2 py-2.5 px-4 text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating password…
            </>
          ) : (
            'Update password & continue'
          )}
        </button>
      </form>

      {!isModal && (
        <div className="pt-3 border-t border-[var(--border-subtle)] flex justify-center">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out instead
          </button>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#04070E]/80 backdrop-blur-sm flex items-center justify-center p-4 tc-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose && !isSubmitting) onClose();
        }}
      >
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex items-center justify-center p-6 relative overflow-hidden tc-ambient-hero">
      <div className="absolute inset-0 tc-grid-bg opacity-45 pointer-events-none" aria-hidden="true" />
      {card}
    </div>
  );
};
