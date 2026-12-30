import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldCheck,
  X,
} from 'lucide-react';
import { MapView } from './components/Map/MapView';
import { useAppStore } from './store/useAppStore';

const TOAST_STYLES = {
  info: {
    container: 'border-sky-500/30 bg-slate-900/95 text-sky-100',
    iconClass: 'text-sky-400',
    Icon: Info,
  },
  success: {
    container: 'border-emerald-500/30 bg-slate-900/95 text-emerald-100',
    iconClass: 'text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-500/30 bg-slate-900/95 text-amber-100',
    iconClass: 'text-amber-400',
    Icon: AlertTriangle,
  },
  error: {
    container: 'border-rose-500/30 bg-slate-900/95 text-rose-100',
    iconClass: 'text-rose-400',
    Icon: AlertCircle,
  },
} as const;

export default function App() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <MapView />

      {/* Minimal Phase 1 brand badge (Phase 3 expands this into TopBar) */}
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-900/90 px-3 py-2 text-slate-100 shadow-lg backdrop-blur-md">
        <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
        <h1 className="text-sm font-semibold tracking-tight">CCTV Hopper</h1>
      </div>

      {/* Non-intrusive toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed bottom-6 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4"
        >
          {toasts.map((toast) => {
            const { container, iconClass, Icon } = TOAST_STYLES[toast.type];
            const isAlert = toast.type === 'warning' || toast.type === 'error';

            return (
              <div
                key={toast.id}
                role={isAlert ? 'alert' : 'status'}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-xl backdrop-blur-md ${container}`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`}
                  aria-hidden="true"
                />
                <p className="flex-1 leading-snug">{toast.message}</p>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
