import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
}

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-14 right-4 z-[80] flex max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const icon =
          toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--fb-accent)]" />
          ) : toast.kind === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--fb-danger)]" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[var(--fb-text-secondary)]" />
          );

        const borderClass =
          toast.kind === 'error'
            ? 'border-[var(--fb-danger-border)]'
            : toast.kind === 'success'
              ? 'border-[var(--fb-accent-border)]'
              : 'border-[var(--fb-border-strong)]';

        return (
          <div
            key={toast.id}
            className={`animate-fb-toast fb-glass-toast pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium text-[var(--fb-text)] ${borderClass}`}
          >
            <div className="mt-0.5">{icon}</div>
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(toast.id)}
              className="rounded p-0.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
