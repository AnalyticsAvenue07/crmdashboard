import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ArrowRight, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DataFlowScene } from '../DataFlowScene';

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
    <div className="min-h-screen bg-[#0B0E14] text-[#E8EAED] flex flex-col lg:flex-row relative overflow-hidden">
      {/* Left Brand Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-[48%] relative flex-col justify-between p-12 border-r border-[#242938] bg-[#0D1119] overflow-hidden">
        <DataFlowScene className="opacity-35" />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-[8px] bg-[#1A1E29] border border-[#5B8DEF]/40 flex items-center justify-center font-bold text-sm text-[#5B8DEF] font-mono shadow-lg shadow-[#5B8DEF]/10">
            TC
          </div>
          <div>
            <p className="text-sm font-semibold tracking-[0.04em] uppercase text-[#E8EAED]">
              TeleCRM Intelligence
            </p>
            <p className="text-[11px] text-[#8A8F9C] font-mono">
              Enterprise Campaign & Lead Operations
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[4px] bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 text-[11px] font-mono text-[#5B8DEF]">
            <ShieldCheck className="h-3.5 w-3.5" />
            ROLE-BASED ACCESS CONTROL
          </div>
          <h1 className="text-3xl font-semibold tracking-tight leading-tight text-[#E8EAED]">
            Unified CRM intelligence with granular security.
          </h1>
          <p className="text-sm text-[#8A8F9C] leading-relaxed">
            Monitor campaign cohorts, assignee performance, organic lead conversions, and
            multi-channel outreach from a single audited workspace.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { label: 'Approval Gate', value: 'Super Admin' },
              { label: 'Session Auth', value: 'HttpOnly + CSRF' },
              { label: 'Audit Trail', value: '100% Logged' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="p-3 rounded-[6px] bg-[#12151D]/90 border border-[#242938]"
              >
                <span className="text-[10px] uppercase tracking-wider text-[#565B68] font-mono block">
                  {stat.label}
                </span>
                <span className="text-xs font-semibold text-[#E8EAED] mt-1 block">
                  {stat.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-[11px] text-[#565B68] font-mono">
          Analytics Avenue • Secure CRM Platform • Asia/Kolkata (IST)
        </p>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 relative z-10">
        <div className="w-full max-w-[420px] space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-3 lg:hidden mb-2">
            <div className="h-9 w-9 rounded-[6px] bg-[#1A1E29] border border-[#5B8DEF]/40 flex items-center justify-center font-bold text-xs text-[#5B8DEF] font-mono">
              TC
            </div>
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-[#E8EAED]">
                TeleCRM Intelligence
              </p>
              <p className="text-[11px] text-[#8A8F9C]">Enterprise CRM Dashboard</p>
            </div>
          </div>

          <div className="bg-[#12151D] border border-[#242938] rounded-[10px] p-7 sm:p-8 shadow-2xl shadow-black/40 space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-[#E8EAED]">
                Sign in to your account
              </h2>
              <p className="text-xs text-[#8A8F9C]">
                Enter your authorized workspace credentials to continue.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[#F0655B]/10 border border-[#F0655B]/35 text-xs text-[#F0655B]"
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
                  className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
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
                    placeholder="you@company.com"
                    className={`w-full pl-9 pr-3.5 py-2.5 bg-[#0B0E14] border rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition ${
                      fieldErrors.email
                        ? 'border-[#F0655B] focus:border-[#F0655B]'
                        : 'border-[#242938] focus:border-[#5B8DEF]'
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="text-[11px] text-[#F0655B]">{fieldErrors.email}</p>
                )}
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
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
                    placeholder="Enter your password"
                    className={`w-full pl-9 pr-10 py-2.5 bg-[#0B0E14] border rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition ${
                      fieldErrors.password
                        ? 'border-[#F0655B] focus:border-[#F0655B]'
                        : 'border-[#242938] focus:border-[#5B8DEF]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#565B68] hover:text-[#E8EAED] transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="text-[11px] text-[#F0655B]">{fieldErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] disabled:opacity-60 disabled:cursor-not-allowed text-[#0B0E14] text-sm font-semibold transition cursor-pointer mt-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-[#242938] flex items-center justify-between text-xs">
              <span className="text-[#8A8F9C]">New to TeleCRM?</span>
              <button
                type="button"
                onClick={onSwitchToRegister}
                className="text-[#5B8DEF] hover:text-[#7DA5F4] font-medium transition cursor-pointer"
              >
                Create Account →
              </button>
            </div>
          </div>

          <p className="text-center text-[11px] text-[#565B68]">
            New accounts require Super Admin approval before dashboard access is granted.
          </p>
        </div>
      </div>
    </div>
  );
};
