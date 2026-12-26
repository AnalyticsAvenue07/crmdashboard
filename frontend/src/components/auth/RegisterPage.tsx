import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  CheckCircle2,
  Circle,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DataFlowScene } from '../DataFlowScene';

interface RegisterPageProps {
  onSwitchToLogin: () => void;
}

interface PasswordRule {
  label: string;
  met: boolean;
}

function getPasswordRules(pw: string): PasswordRule[] {
  return [
    { label: 'At least 8 characters', met: pw.length >= 8 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(pw) },
    { label: 'One lowercase letter', met: /[a-z]/.test(pw) },
    { label: 'One number', met: /\d/.test(pw) },
    { label: 'One special character', met: /[^A-Za-z0-9\s]/.test(pw) },
  ];
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onSwitchToLogin }) => {
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string>('');

  const rules = useMemo(() => getPasswordRules(password), [password]);
  const allRulesMet = rules.every((r) => r.met);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!allRulesMet) {
      setError('Please meet all password strength requirements.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await register({
        full_name: cleanName,
        email: cleanEmail,
        password,
        confirm_password: confirmPassword,
      });
      setRegisteredEmail(res.email);
      setSuccessMessage(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E8EAED] flex items-center justify-center p-6 sm:p-10 relative overflow-hidden">
      <DataFlowScene className="opacity-20" />

      <div className="w-full max-w-[460px] relative z-10 space-y-5">
        <div className="flex items-center justify-center gap-3">
          <div className="h-9 w-9 rounded-[6px] bg-[#1A1E29] border border-[#5B8DEF]/40 flex items-center justify-center font-bold text-xs text-[#5B8DEF] font-mono">
            TC
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-[#E8EAED]">
              TeleCRM Intelligence
            </p>
            <p className="text-[11px] text-[#8A8F9C] font-mono">Account Registration</p>
          </div>
        </div>

        <div className="bg-[#12151D] border border-[#242938] rounded-[10px] p-7 sm:p-8 shadow-2xl shadow-black/40">
          {successMessage ? (
            <div className="text-center space-y-5 py-2">
              <div className="mx-auto h-12 w-12 rounded-full bg-[#3DD68C]/10 border border-[#3DD68C]/35 flex items-center justify-center text-[#3DD68C]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-semibold text-[#E8EAED]">Registration Submitted</h2>
                <p className="text-xs text-[#3DD68C] leading-relaxed font-medium">
                  {successMessage}
                </p>
              </div>
              <div className="p-3.5 rounded-[6px] bg-[#0B0E14] border border-[#242938] text-left space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#8A8F9C]">Registered Email</span>
                  <span className="text-[#E8EAED] font-mono">{registeredEmail}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8A8F9C]">Account Status</span>
                  <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-mono font-semibold bg-[#5B8DEF]/10 border border-[#5B8DEF]/30 text-[#5B8DEF]">
                    PENDING APPROVAL
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8A8F9C]">Assigned Role</span>
                  <span className="text-[#565B68] font-mono">Unassigned</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="w-full py-2.5 px-4 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] text-[#0B0E14] text-sm font-semibold transition cursor-pointer"
              >
                Return to Sign In
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-[#E8EAED]">
                  Create your account
                </h2>
                <p className="text-xs text-[#8A8F9C]">
                  Request access to TeleCRM. A Super Admin must approve your account and assign a
                  role before you can view CRM data.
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
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-name"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jane Doe"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-email"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                  >
                    Work Email Address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="jane@company.com"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-password"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full pl-9 pr-10 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#565B68] hover:text-[#E8EAED] transition cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  {/* Password strength checklist */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1.5">
                    {rules.map((rule) => (
                      <div
                        key={rule.label}
                        className={`flex items-center gap-1.5 text-[11px] ${
                          rule.met ? 'text-[#3DD68C]' : 'text-[#565B68]'
                        }`}
                      >
                        {rule.met ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        ) : (
                          <Circle className="h-3 w-3 shrink-0" />
                        )}
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-confirm"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-[#8A8F9C]"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#565B68]" />
                    <input
                      id="reg-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full pl-9 pr-10 py-2.5 bg-[#0B0E14] border border-[#242938] focus:border-[#5B8DEF] rounded-[6px] text-sm text-[#E8EAED] placeholder-[#565B68] focus:outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#565B68] hover:text-[#E8EAED] transition cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 p-2.5 rounded-[6px] bg-[#5B8DEF]/5 border border-[#5B8DEF]/20 text-[11px] text-[#8A8F9C]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#5B8DEF] shrink-0 mt-0.5" />
                  <span>
                    All new accounts start as <strong className="text-[#E8EAED]">PENDING</strong>{' '}
                    with no CRM access until approved by the Super Admin.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-[6px] bg-[#5B8DEF] hover:bg-[#4C7FE5] disabled:opacity-60 disabled:cursor-not-allowed text-[#0B0E14] text-sm font-semibold transition cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting Request...
                    </>
                  ) : (
                    'Create Account'
                  )}
                </button>
              </form>

              <div className="pt-4 border-t border-[#242938]">
                <button
                  type="button"
                  onClick={onSwitchToLogin}
                  className="inline-flex items-center gap-1.5 text-xs text-[#8A8F9C] hover:text-[#E8EAED] transition cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Sign In
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
