import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { subscribeToasts, ToastMessage } from '../services/exportService';

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToasts((newToast) => {
      setToasts((prev) => [...prev, newToast]);

      // Auto-dismiss info and success after 4 seconds, error after 7 seconds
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
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        const borderColor = isSuccess ? 'border-[#3DD68C]/40' : isError ? 'border-[#F0655B]/40' : 'border-[#5B8DEF]/40';
        const bgColor = isSuccess ? 'bg-[#12151D]' : isError ? 'bg-[#1A1315]' : 'bg-[#12151D]';
        const iconColor = isSuccess ? 'text-[#3DD68C]' : isError ? 'text-[#F0655B]' : 'text-[#5B8DEF]';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-[8px] border ${borderColor} ${bgColor} shadow-xl backdrop-blur-md transition-all duration-200 animate-in slide-in-from-bottom-2`}
          >
            <div className="shrink-0 mt-0.5">
              {isSuccess ? (
                <CheckCircle2 className={`w-4 h-4 ${iconColor}`} />
              ) : isError ? (
                <AlertCircle className={`w-4 h-4 ${iconColor}`} />
              ) : (
                <Info className={`w-4 h-4 ${iconColor}`} />
              )}
            </div>

            <div className="flex-1 text-xs">
              <h4 className="font-semibold text-[#E8EAED] tracking-tight">{toast.title}</h4>
              {toast.message && <p className="text-[#8A8F9C] text-[11px] mt-0.5 leading-snug">{toast.message}</p>}
            </div>

            <button
              onClick={() => removeToast(toast.id)}
              className="text-[#8A8F9C] hover:text-[#E8EAED] p-1 rounded transition shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
