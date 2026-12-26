import React, { useMemo, useState } from 'react';
import { KeyRound, Lock, Eye, EyeOff, CheckCircle2, Circle, AlertCircle, Loader2, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DataFlowScene } from '../DataFlowScene';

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
  const allMet = rules.every((r) => r.met);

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
    <div className="w-full max-w-[440px] bg-[#12151D] border border-[#242938] rounded-[10px] p-7 shadow-2xl shadow-black/40 relative z-10 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[8px] bg-[#5B8DEF]/10 border border-[#5B8DEF]/35 flex items-center justify-center text-[#5B8DEF]">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#E8EAED]">
              {isModal ? 'Change Password' : 'Update Temporary Password'}
            </h2>
            <p className="text-[11px] text-[#8A8F9C] font-mono">{user?.email}</p>
          </div>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-[#8A8F9C] hover:text-[#E8EAED] px-2 py-1 rounded border border-[#242938] cursor-pointer"
          >
            Close
          </button>
        )}
      </div>

      {!isModal && (
        <div className="p-3 rounded-[6px] bg-[#5B8DEF]/8 border border-[#5B8DEF]/25 text-xs text-[#8A8F9C] leading-relaxed">
          For security, you must replace your temporary initial password before accessing the
          TeleCRM dashboard.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[#F0655B]/10 border border-[#F0655B]/35 text-xs text-[#F0655B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="cp-current"
            className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
          >
            Current Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
            <input
              id="cp-current"
              type={showCurrent ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full pl-9 pr-10 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((p) => !p)}
              aria-label={showCurrent ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#565B68] hover:text-[#E8EAED] cursor-pointer"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cp-new"
            className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
          >
            New Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
            <input
              id="cp-new"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full pl-9 pr-10 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNew((p) => !p)}
              aria-label={showNew ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#565B68] hover:text-[#E8EAED] cursor-pointer"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
            {rules.map((r) => (
              <div
                key={r.label}
                className={`flex items-center gap-1.5 text-[11px] ${
                  r.met ? 'text-[#3DD68C]' : 'text-[#565B68]'
                }`}
              >
                {r.met ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                <span>{r.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cp-confirm"
            className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
          >
            Confirm New Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
            <input
              id="cp-confirm"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] disabled:opacity-60 text-[#0B0E14] text-sm font-semibold transition cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating Password...
            </>
          ) : (
            'Update Password & Continue'
          )}
        </button>
      </form>

      {!isModal && (
        <div className="pt-3 border-t border-[#242938] flex justify-center">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 text-xs text-[#8A8F9C] hover:text-[#E8EAED] cursor-pointer"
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
      <div className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-sm flex items-center justify-center p-4">
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E8EAED] flex items-center justify-center p-6 relative overflow-hidden">
      <DataFlowScene className="opacity-20" />
      {card}
    </div>
  );
};
