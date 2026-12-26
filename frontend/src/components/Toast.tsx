import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { subscribeToasts, ToastMessage } from '../services/exportService';

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToasts((newToast) => {
      setToasts((prev) => [...prev, newToast]);

      const timeout = newToast.type === 'error' ? 7000 : 4000;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== newToast.id));
      }, timeout);
    });

    return unsubscribe;
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-5 right-5 z-[80] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        const accentColor = isSuccess
          ? 'var(--success)'
          : isError
          ? 'var(--danger)'
          : 'var(--accent-primary)';
        const borderColor = isSuccess
          ? 'var(--success-border)'
          : isError
          ? 'var(--danger-border)'
          : 'var(--accent-border)';

        return (
          <div
            key={toast.id}
            role={isError ? 'alert' : 'status'}
            className="pointer-events-auto relative overflow-hidden flex items-start gap-3 p-3.5 rounded-[11px] bg-[var(--bg-elevated)] border tc-slide-up"
            style={{ borderColor, boxShadow: 'var(--shadow-modal)' }}
          >
            <div
              className="absolute left-0 top-0 bottom-0 w-[3px]"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            />
            <div className="shrink-0 mt-0.5 pl-1">
              {isSuccess ? (
                <CheckCircle2 className="w-4 h-4" style={{ color: accentColor }} />
              ) : isError ? (
                <AlertCircle className="w-4 h-4" style={{ color: accentColor }} />
              ) : (
                <Info className="w-4 h-4" style={{ color: accentColor }} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <h4 className="text-[12.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
                {toast.title}
              </h4>
              {toast.message && (
                <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                  {toast.message}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5 p-1 rounded-[5px] transition shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
