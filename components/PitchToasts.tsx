'use client';

import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { PitchToast } from '@/lib/pitch-types';

interface PitchToastsProps {
  toasts: PitchToast[];
  onDismiss: (id: string) => void;
}

export function PitchToasts({ toasts, onDismiss }: PitchToastsProps) {
  return (
    <div
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const styles =
            toast.type === 'success'
              ? 'border-[#A7F3D0] bg-[#FFFFFF] text-[#0F172A]'
              : toast.type === 'error'
                ? 'border-[#FECDD3] bg-[#FFFFFF] text-[#0F172A]'
                : toast.type === 'warning'
                  ? 'border-[#FDE68A] bg-[#FFFFFF] text-[#0F172A]'
                  : 'border-[#BAE6FD] bg-[#FFFFFF] text-[#0F172A]';

          const Icon =
            toast.type === 'success'
              ? CheckCircle2
              : toast.type === 'error' || toast.type === 'warning'
                ? AlertCircle
                : Info;

          const iconColor =
            toast.type === 'success'
              ? 'text-[#15803D]'
              : toast.type === 'error'
                ? 'text-[#BE123C]'
                : toast.type === 'warning'
                  ? 'text-[#B45309]'
                  : 'text-[#0284C7]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3.5 shadow-lg shadow-slate-900/[0.06] ${styles}`}
            >
              <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#0F172A] leading-snug">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-[12px] text-[#475569] leading-snug">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="rounded p-0.5 text-[#94A3B8] hover:text-[#0F172A] transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
