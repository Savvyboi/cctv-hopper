import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { ToastMessage } from '../../types/surveillance';

const TOAST_STYLES: Record<
  ToastMessage['type'],
  { container: string; iconClass: string; Icon: typeof Info }
> = {
  info: {
    container: 'border-sky-200 bg-white/95 text-slate-900',
    iconClass: 'text-sky-600',
    Icon: Info,
  },
  success: {
    container: 'border-emerald-200 bg-white/95 text-slate-900',
    iconClass: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-200 bg-white/95 text-slate-900',
    iconClass: 'text-amber-600',
    Icon: AlertTriangle,
  },
  error: {
    container: 'border-rose-200 bg-white/95 text-slate-900',
    iconClass: 'text-rose-600',
    Icon: XCircle,
  },
};

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => {
        const { container, iconClass, Icon } = TOAST_STYLES[toast.type];
        const role =
          toast.type === 'error' || toast.type === 'warning' ? 'alert' : 'status';

        return (
          <div
            key={toast.id}
            role={role}
            className={`pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-lg backdrop-blur ${container}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} aria-hidden="true" />
            <span className="leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="ml-1 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
