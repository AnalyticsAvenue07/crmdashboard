import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ArrowRight, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandMark } from '../ui/BrandMark';
import { AuthVisualPanel } from './AuthVisualPanel';

interface LoginPageProps {
  onSwitchToRegister: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSwitchToRegister }) => {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    const trimmed = email.trim();
    if (!trimmed) {
      next.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      next.email = 'Please enter a valid email address.';
    }
    if (!password) {
      next.password = 'Password is required.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      await login({ email: email.trim().toLowerCase(), password });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in. Please try again.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col lg:flex-row relative overflow-hidden">
      <AuthVisualPanel />

      {/* Right Sign-In Column */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 relative">
        <div
          className="absolute inset-0 pointer-events-none lg:hidden tc-ambient-hero"
          aria-hidden="true"
        />

        <div className="w-full max-w-[420px] space-y-6 relative z-10 tc-slide-up">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-3 lg:hidden">
            <BrandMark size="md" />
            <div>
              <p className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                TeleCRM Intelligence
              </p>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Enterprise Campaign Analytics
              </p>
            </div>
          </div>

          <div
            className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card)] p-7 sm:p-8 space-y-6"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="space-y-1.5">
              <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Welcome back
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Sign in with your authorized workspace credentials.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[12.5px] text-[var(--danger)] tc-fade-in"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Email */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                    placeholder="you@company.com"
                    className={`tc-input w-full pl-9 pr-3.5 py-2.5 text-[13.5px] ${
                      fieldErrors.email ? 'border-[var(--danger)] focus:border-[var(--danger)] focus:shadow-[0_0_0_3px_rgba(241,109,109,0.16)]' : ''
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p id="login-email-error" className="text-[11.5px] text-[var(--danger)]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password)
                        setFieldErrors((p) => ({ ...p, password: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                    placeholder="Enter your password"
                    className={`tc-input w-full pl-9 pr-10 py-2.5 text-[13.5px] ${
                      fieldErrors.password ? 'border-[var(--danger)] focus:border-[var(--danger)] focus:shadow-[0_0_0_3px_rgba(241,109,109,0.16)]' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="login-password-error" className="text-[11.5px] text-[var(--danger)]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="tc-btn-primary w-full flex items-center justify-center gap-2 py-2.5 px-4 text-[13.5px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed mt-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between text-[12.5px]">
              <span className="text-[var(--text-muted)]">Need workspace access?</span>
              <button
                type="button"
                onClick={onSwitchToRegister}
                className="text-[var(--accent-primary)] hover:text-[#8BB3FA] font-medium transition cursor-pointer"
              >
                Create account →
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-[11.5px] text-[var(--text-muted)] text-center">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <span>New accounts require administrator approval before access is granted.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
