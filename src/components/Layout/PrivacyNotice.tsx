import { useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Globe,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getOsmApiUrl, isDevSandbox } from '../../api/auth';
import { PRIVACY_STORAGE_KEY, useAppStore } from '../../store/useAppStore';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1';

interface PrivacyNoticeDialogProps {
  privacyAccepted: boolean;
  onAccept: () => void;
  onClose: () => void;
}

function PrivacyNoticeDialog({
  privacyAccepted,
  onAccept,
  onClose,
}: PrivacyNoticeDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const checkboxId = useId();
  const descriptionId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  const devSandbox = isDevSandbox();
  const apiUrl = getOsmApiUrl();
  const targetLabel = devSandbox ? 'OSM Dev Sandbox' : 'OpenStreetMap';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-notice-title"
        aria-describedby={descriptionId}
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="privacy-notice-title"
                className="text-base font-semibold tracking-tight text-slate-900"
              >
                Privacy &amp; Mapping Guidelines
              </h2>
              <p id={descriptionId} className="text-xs text-slate-500">
                Please review how CCTV Hopper handles data and what may be mapped.
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close privacy notice"
            className={`rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto px-5 py-4 text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            <div>
              <h3 className="font-semibold text-slate-900">
                Publicly accessible spaces only
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Only map surveillance cameras observing publicly accessible spaces such as
                streets, sidewalks, transit stations, and public squares.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-rose-200/80 bg-rose-50/60 p-3">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <div>
              <h3 className="font-semibold text-slate-900">
                Restricted areas prohibited
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Never map restricted military, diplomatic, or private residential interiors.
                Do not record personally identifying details in notes or tags.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
            <Lock
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <h3 className="font-semibold text-slate-900">
                Local-only privacy guarantees
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Zero backend, zero analytics, zero tracking cookies, and zero logging of
                user coordinates or search history. Only a local acknowledgement flag (
                <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] text-slate-800">
                  {PRIVACY_STORAGE_KEY}
                </code>
                ) is stored in <code className="font-mono text-[11px]">localStorage</code>{' '}
                (plus local OAuth 2.0 PKCE session data managed by{' '}
                <code className="font-mono text-[11px]">osm-auth</code> only when you sign
                in).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900">
                Direct OpenStreetMap publishing
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Edits publish directly from your browser to OpenStreetMap under your OSM
                account, currently targeting{' '}
                <span className="font-medium text-slate-900">{targetLabel}</span> (
                <code className="break-all font-mono text-[11px] text-slate-700">
                  {apiUrl}
                </code>
                ).
              </p>
            </div>
          </div>

          {!privacyAccepted && (
            <label
              htmlFor={checkboxId}
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 transition hover:bg-slate-50"
            >
              <input
                id={checkboxId}
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 accent-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1"
              />
              <span className="text-xs font-medium leading-relaxed text-slate-800">
                I understand and agree to map only publicly accessible cameras.
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3">
          {privacyAccepted ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Guidelines accepted
              </span>
              <button
                type="button"
                onClick={onClose}
                className={`rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 ${FOCUS_RING}`}
              >
                Close
              </button>
            </>
          ) : (
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className={`rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 ${FOCUS_RING}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!acknowledged}
                onClick={onAccept}
                className={`rounded-xl border border-emerald-700 bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-500 ${FOCUS_RING}`}
              >
                I Understand &amp; Agree
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PrivacyNotice() {
  const privacyAccepted = useAppStore((s) => s.privacyAccepted);
  const privacyModalOpen = useAppStore((s) => s.privacyModalOpen);
  const acceptPrivacy = useAppStore((s) => s.acceptPrivacy);
  const closePrivacyModal = useAppStore((s) => s.closePrivacyModal);

  if (!privacyModalOpen) {
    return null;
  }

  return (
    <PrivacyNoticeDialog
      privacyAccepted={privacyAccepted}
      onAccept={acceptPrivacy}
      onClose={closePrivacyModal}
    />
  );
}
