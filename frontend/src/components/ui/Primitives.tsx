import React, { useState } from 'react';
import { Copy, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';

export const SurfaceCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={cn('tc-card overflow-hidden', className)}>{children}</div>
);

export const SectionHeader: React.FC<{
  icon?: React.ReactNode;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}> = ({ icon, eyebrow, title, description, actions, className }) => (
  <div
    className={cn(
      'px-5 py-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3',
      className,
    )}
  >
    <div className="min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        {eyebrow}
        <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em] flex items-center gap-2">
          {icon}
          <span>{title}</span>
        </h2>
      </div>
      {description && (
        <p className="text-[12px] text-[var(--text-muted)] mt-1 leading-relaxed">
          {description}
        </p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div
    className={cn('animate-pulse rounded-[6px] bg-slate-400/10', className)}
    aria-hidden="true"
  />
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center text-center py-12 px-6 gap-2',
      className,
    )}
  >
    {icon && (
      <div className="h-10 w-10 rounded-[10px] bg-[var(--bg-secondary)] border border-[var(--border-default)] flex items-center justify-center text-[var(--text-muted)] mb-1">
        {icon}
      </div>
    )}
    <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
    {description && (
      <p className="text-[12px] text-[var(--text-muted)] max-w-sm leading-relaxed">
        {description}
      </p>
    )}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}> = ({ title = 'Something went wrong', message, onRetry, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center text-center py-10 px-6 gap-2.5',
      className,
    )}
  >
    <div className="h-10 w-10 rounded-[10px] bg-[var(--danger-bg)] border border-[var(--danger-border)] flex items-center justify-center text-[var(--danger)]">
      <AlertTriangle className="h-5 w-5" />
    </div>
    <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
    <p className="text-[12px] text-[var(--text-secondary)] max-w-md font-mono">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="tc-btn-secondary mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry
      </button>
    )}
  </div>
);

export const CopyButton: React.FC<{
  value: string;
  label?: string;
  className?: string;
}> = ({ value, label = 'Copy', className }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : `${label}: ${value}`}
      aria-label={copied ? 'Copied to clipboard' : label}
      className={cn(
        'inline-flex items-center justify-center h-6 w-6 rounded-[5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer shrink-0',
        copied && 'text-[var(--success)] hover:text-[var(--success)]',
        className,
      )}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
    </button>
  );
};
