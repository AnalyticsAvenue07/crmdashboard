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
import { BrandMark } from '../ui/BrandMark';
import { AuthVisualPanel } from './AuthVisualPanel';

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
  const metCount = rules.filter((r) => r.met).length;
  const allRulesMet = metCount === rules.length;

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
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col lg:flex-row relative overflow-hidden">
      <AuthVisualPanel
        badge="Controlled Provisioning"
        headline="Request secure access to TeleCRM."
        subtitle="Every new account is provisioned in a pending state and reviewed by a Super Admin before dashboard visibility or role permissions are granted."
      />

      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 relative">
        <div
          className="absolute inset-0 pointer-events-none lg:hidden tc-ambient-hero"
          aria-hidden="true"
        />

        <div className="w-full max-w-[460px] relative z-10 space-y-5 tc-slide-up">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-center gap-3 lg:hidden">
            <BrandMark size="md" />
            <div>
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                TeleCRM Intelligence
              </p>
              <p className="text-[11.5px] text-[var(--text-muted)]">Account Registration</p>
            </div>
          </div>

          <div
            className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card)] p-7 sm:p-8"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            {successMessage ? (
              <div className="text-center space-y-5 py-2 tc-fade-in">
                <div className="mx-auto h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center text-[var(--success)]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                    Registration submitted
                  </h2>
                  <p className="text-[13px] text-[var(--success)] leading-relaxed font-medium">
                    {successMessage}
                  </p>
                </div>
                <div className="p-4 rounded-[10px] bg-[var(--bg-inset)] border border-[var(--border-default)] text-left space-y-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">Registered email</span>
                    <span className="text-[var(--text-primary)] font-mono truncate">
                      {registeredEmail}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">Account status</span>
                    <span className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-mono font-semibold bg-[var(--info-bg)] border border-[var(--info-border)] text-[var(--info)]">
                      PENDING APPROVAL
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">Assigned role</span>
                    <span className="text-[var(--text-muted)] font-mono">Unassigned</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSwitchToLogin}
                  className="tc-btn-primary w-full py-2.5 px-4 text-[13.5px] font-semibold cursor-pointer"
                >
                  Return to sign in
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                    Create your account
                  </h2>
                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                    Submit an access request for TeleCRM. Newly registered accounts require Super
                    Admin approval before accessing the application.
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
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-name"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Jane Doe"
                        className="tc-input w-full pl-9 pr-3.5 py-2.5 text-[13.5px]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-email"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Work email address
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="jane@company.com"
                        className="tc-input w-full pl-9 pr-3.5 py-2.5 text-[13.5px]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-password"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="tc-input w-full pl-9 pr-10 py-2.5 text-[13.5px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    {/* Strength meter bar */}
                    {password.length > 0 && (
                      <div className="flex gap-1 pt-1" aria-hidden="true">
                        {[1, 2, 3, 4, 5].map((step) => (
                          <div
                            key={step}
                            className="h-1 flex-1 rounded-full transition-colors duration-200"
                            style={{
                              backgroundColor:
                                step <= metCount ? strengthColor : 'rgba(148,163,184,0.14)',
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {/* Password strength checklist */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-1 pt-1">
                      {rules.map((rule) => (
                        <div
                          key={rule.label}
                          className={`flex items-center gap-1.5 text-[11.5px] transition-colors ${
                            rule.met ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {rule.met ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-confirm"
                      className="block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
                      <input
                        id="reg-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="tc-input w-full pl-9 pr-10 py-2.5 text-[13.5px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((p) => !p)}
                        aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[11.5px] text-[var(--text-secondary)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                    <span>
                      All new accounts start as{' '}
                      <strong className="text-[var(--text-primary)] font-mono">PENDING</strong> with
                      no CRM access until approved by an administrator.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="tc-btn-primary w-full flex items-center justify-center gap-2 py-2.5 px-4 text-[13.5px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Submitting request…
                      </>
                    ) : (
                      'Create account'
                    )}
                  </button>
                </form>

                <div className="pt-4 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={onSwitchToLogin}
                    className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to sign in
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
