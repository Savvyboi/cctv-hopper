import { useEffect } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CAMERA_TYPE_COLORS } from '../Map/CameraLayer';
import { isDevSandbox } from '../../api/auth';
import { useAppStore } from '../../store/useAppStore';
import {
  isMissingTransparencyInfo,
  resolveCameraType,
  type CameraType,
  type SignageStatus,
  type SurveillanceNode,
} from '../../types/surveillance';
import { parseCameraDirection } from '../../utils/fov';

export interface CameraDetailsProps {
  camera: SurveillanceNode;
  onClose: () => void;
  onVerify?: (node: SurveillanceNode) => void;
  onEdit?: (node: SurveillanceNode) => void;
  isVerifying?: boolean;
}

const CAMERA_TYPE_LABELS: Readonly<Record<CameraType, string>> = {
  fixed: 'Fixed',
  dome: 'Dome',
  panning: 'Panning',
  alpr: 'ALPR',
  unknown: 'Unknown',
};

const COMPASS_POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const ISO_DATE_PREFIX_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

function formatTagLabel(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function normalizeSignage(raw?: string): SignageStatus {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'yes') {
    return 'yes';
  }
  if (normalized === 'no') {
    return 'no';
  }
  return 'unknown';
}

function formatBearing(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  const compassIndex = Math.round(normalized / 22.5) % COMPASS_POINTS.length;
  const formattedDeg = Number.isInteger(normalized)
    ? String(normalized)
    : normalized.toFixed(1).replace(/\.0$/, '');
  return `${formattedDeg}° (${COMPASS_POINTS[compassIndex]})`;
}

type VerificationFreshness =
  | { status: 'missing' }
  | { status: 'invalid'; raw: string }
  | { status: 'stale'; raw: string }
  | { status: 'recent'; raw: string };

function evaluateCheckDate(raw?: string): VerificationFreshness {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return { status: 'missing' };
  }

  const isoMatch = ISO_DATE_PREFIX_RE.exec(trimmed);
  let parsedMs = Number.NaN;

  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1], 10);
    const month = isoMatch[2] ? Number.parseInt(isoMatch[2], 10) : 1;
    const day = isoMatch[3] ? Number.parseInt(isoMatch[3], 10) : 1;

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const candidate = Date.UTC(year, month - 1, day);
      const checkDate = new Date(candidate);
      if (
        checkDate.getUTCFullYear() === year &&
        checkDate.getUTCMonth() === month - 1 &&
        checkDate.getUTCDate() === day
      ) {
        parsedMs = candidate;
      }
    }
  } else {
    parsedMs = Date.parse(trimmed);
  }

  if (!Number.isFinite(parsedMs)) {
    return { status: 'invalid', raw: trimmed };
  }

  if (Date.now() - parsedMs > ONE_YEAR_MS) {
    return { status: 'stale', raw: trimmed };
  }

  return { status: 'recent', raw: trimmed };
}

function getOsmNodeUrl(id: number): { href: string; label: string } {
  if (isDevSandbox()) {
    return {
      href: `https://master.apis.dev.openstreetmap.org/node/${id}`,
      label: 'View on OpenStreetMap Dev',
    };
  }

  return {
    href: `https://www.openstreetmap.org/node/${id}`,
    label: 'View on OpenStreetMap',
  };
}

export function CameraDetails({
  camera,
  onClose,
  onVerify,
  onEdit,
  isVerifying = false,
}: CameraDetailsProps) {
  const cameraType = resolveCameraType(camera);
  const typeColor = CAMERA_TYPE_COLORS[cameraType];
  const typeLabel = CAMERA_TYPE_LABELS[cameraType];
  const missingInfo = isMissingTransparencyInfo(camera);

  const signage = normalizeSignage(camera.tags['surveillance:signage']);
  const operator = camera.tags['operator']?.trim() || '';
  const checkDateState = evaluateCheckDate(camera.tags['check_date']);

  const mountLabel = formatTagLabel(camera.tags['camera:mount']);
  const zoneLabel = formatTagLabel(camera.tags['surveillance:zone']);
  const rawDirection = camera.tags['camera:direction']?.trim() || '';
  const parsedDirection = parseCameraDirection(rawDirection || undefined);
  const angle = camera.tags['camera:angle']?.trim() || '';
  const note = camera.tags['note']?.trim() || '';

  const osmLink = getOsmNodeUrl(camera.id);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !useAppStore.getState().privacyModalOpen) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <aside
      aria-label="Camera details"
      className="fixed bottom-0 inset-x-0 z-30 max-h-[75vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white/95 text-slate-900 shadow-2xl backdrop-blur md:bottom-4 md:left-auto md:right-4 md:top-[116px] md:w-96 md:max-h-none md:rounded-2xl"
    >
      {/* Mobile drag handle indicator */}
      <div className="flex justify-center pt-2.5 md:hidden" aria-hidden="true">
        <div className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      {/* Header */}
      <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: typeColor }}
                aria-hidden="true"
              />
              {typeLabel}
            </span>
            <span className="font-mono text-xs font-medium text-slate-500">
              #{camera.id}
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-slate-900">
            Surveillance Camera
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera details"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div className="space-y-4 px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-5">
        {/* Action bar */}
        {(onVerify || onEdit) && (
          <div className="flex items-center gap-2">
            {onVerify && (
              <button
                type="button"
                onClick={() => onVerify(camera)}
                disabled={isVerifying}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1"
              >
                {isVerifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Verify (Still Here)</span>
              </button>
            )}

            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(camera)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
          </div>
        )}

        {/* Transparency & Signage Audit */}
        <section
          aria-label="Transparency and signage audit"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {missingInfo ? (
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              )}
              <span>Transparency Audit</span>
            </h3>
            {missingInfo && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                Needs Info
              </span>
            )}
          </div>

          <dl className="space-y-2.5 text-sm">
            {/* Signage status */}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-600">Signage</dt>
              <dd>
                {signage === 'yes' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Signage Visible
                  </span>
                )}
                {signage === 'no' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800">
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    No Signage Posted
                  </span>
                )}
                {signage === 'unknown' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Signage Unaudited
                  </span>
                )}
              </dd>
            </div>

            {/* Operator */}
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-slate-600">Operator</dt>
              <dd className="text-right">
                {operator ? (
                  <span className="font-medium text-slate-900">{operator}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Unknown / Undisclosed
                  </span>
                )}
              </dd>
            </div>

            {/* Last verified */}
            <div className="flex items-start justify-between gap-3">
              <dt className="flex shrink-0 items-center gap-1 text-slate-600">
                <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Last Verified</span>
              </dt>
              <dd className="flex flex-col items-end gap-1 text-right">
                {checkDateState.status === 'missing' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                    Never verified
                  </span>
                )}
                {checkDateState.status === 'invalid' && (
                  <>
                    <span className="font-mono text-xs text-slate-700">
                      {checkDateState.raw}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                      Invalid date
                    </span>
                  </>
                )}
                {checkDateState.status === 'stale' && (
                  <>
                    <span className="font-mono text-xs text-slate-700">
                      {checkDateState.raw}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Stale (&gt;1 yr)
                    </span>
                  </>
                )}
                {checkDateState.status === 'recent' && (
                  <>
                    <span className="font-mono text-xs text-slate-700">
                      {checkDateState.raw}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                      Verified recently
                    </span>
                  </>
                )}
              </dd>
            </div>
          </dl>
        </section>

        {/* Technical Details */}
        <section aria-label="Technical details">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Technical Details
          </h3>
          <dl className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-xs text-slate-500">Mount</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {mountLabel ?? 'Not specified'}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-xs text-slate-500">Zone</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {zoneLabel ?? 'Not specified'}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-2.5">
              <dt className="text-xs text-slate-500">Direction</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-900">
                {parsedDirection !== null ? (
                  <>
                    <Navigation
                      className="h-3.5 w-3.5 shrink-0 text-sky-600"
                      style={{ transform: `rotate(${parsedDirection}deg)` }}
                      aria-hidden="true"
                    />
                    <span>{formatBearing(parsedDirection)}</span>
                  </>
                ) : (
                  <span>{rawDirection || 'Not specified'}</span>
                )}
              </dd>
            </div>

            {angle && (
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <dt className="text-xs text-slate-500">Tilt Angle</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{angle}</dd>
              </div>
            )}
          </dl>
        </section>

        {/* Note */}
        {note && (
          <section aria-label="Note" className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Note
            </h3>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {note}
            </p>
          </section>
        )}

        {/* Coordinates & OSM link */}
        <footer className="space-y-2.5 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {camera.lat.toFixed(6)}, {camera.lon.toFixed(6)}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-medium text-slate-700">
              v{camera.version}
            </span>
          </div>

          <a
            href={osmLink.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <span>{osmLink.label}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </footer>
      </div>
    </aside>
  );
}
