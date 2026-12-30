import { type FormEvent, useMemo } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  type CameraFilter,
  type SurveillanceNode,
  isMissingTransparencyInfo,
  resolveCameraType,
} from '../../types/surveillance';

export interface TopBarProps {
  onAddCamera?: () => void;
  onOpenPrivacy?: () => void;
  onLogin?: () => void;
  onLogout?: () => void;
}

const COORDINATE_PAIR_RE = /^([+-]?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)([+-]?\d+(?:\.\d+)?)$/;
const OSM_HASH_MAP_RE =
  /#map=([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)(?:$|[&#?/])/;

function isValidLatLon(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

export function parseLocalCoordinates(
  input: string,
): { lat: number; lon: number; zoom?: number } | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const hashMatch = OSM_HASH_MAP_RE.exec(trimmed);
  if (hashMatch) {
    const zoom = Number(hashMatch[1]);
    const lat = Number(hashMatch[2]);
    const lon = Number(hashMatch[3]);

    if (
      Number.isFinite(zoom) &&
      zoom >= 1 &&
      zoom <= 22 &&
      isValidLatLon(lat, lon)
    ) {
      return { lat, lon, zoom };
    }
    return null;
  }

  const pairMatch = COORDINATE_PAIR_RE.exec(trimmed);
  if (pairMatch) {
    const lat = Number(pairMatch[1]);
    const lon = Number(pairMatch[2]);

    if (isValidLatLon(lat, lon)) {
      return { lat, lon };
    }
  }

  return null;
}

interface FilterOption {
  key: CameraFilter;
  label: string;
}

const FILTER_OPTIONS: readonly FilterOption[] = [
  { key: 'all', label: 'All' },
  { key: 'fixed', label: 'Fixed' },
  { key: 'dome', label: 'Dome' },
  { key: 'alpr', label: 'ALPR' },
  { key: 'missing_info', label: 'Missing Info' },
];

function computeFilterCounts(nodes: SurveillanceNode[]): Record<CameraFilter, number> {
  const counts: Record<CameraFilter, number> = {
    all: nodes.length,
    fixed: 0,
    dome: 0,
    alpr: 0,
    missing_info: 0,
  };

  for (const node of nodes) {
    const resolvedType = resolveCameraType(node);
    if (resolvedType === 'fixed' || resolvedType === 'dome' || resolvedType === 'alpr') {
      counts[resolvedType] += 1;
    }
    if (isMissingTransparencyInfo(node)) {
      counts.missing_info += 1;
    }
  }

  return counts;
}

const IS_OSM_DEV = (import.meta.env.VITE_OSM_API_URL || '').includes('dev.openstreetmap.org');

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1';

export function TopBar({ onAddCamera, onOpenPrivacy, onLogin, onLogout }: TopBarProps) {
  const filter = useAppStore((s) => s.filter);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const showFov = useAppStore((s) => s.showFov);
  const auth = useAppStore((s) => s.auth);
  const cameras = useAppStore((s) => s.cameras);
  const setFilter = useAppStore((s) => s.setFilter);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const toggleFov = useAppStore((s) => s.toggleFov);
  const requestFlyTo = useAppStore((s) => s.requestFlyTo);

  const counts = useMemo(() => computeFilterCounts(Object.values(cameras)), [cameras]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseLocalCoordinates(searchQuery);
    if (parsed) {
      requestFlyTo(parsed.lat, parsed.lon, parsed.zoom);
    }
  };

  return (
    <header className="fixed inset-x-2 top-2 z-20 md:inset-x-3 md:top-3">
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 text-slate-900 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex shrink-0 items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
              CCTV Hopper
            </span>
            {IS_OSM_DEV && (
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                OSM Dev
              </span>
            )}
          </div>

          <form
            role="search"
            onSubmit={handleSearchSubmit}
            className="order-last relative flex w-full min-w-[12rem] flex-1 items-center sm:order-none sm:w-auto sm:max-w-md"
          >
            <Search
              className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Filter cameras or paste lat, lon…"
              aria-label="Filter cameras or paste coordinates"
              className={`w-full rounded-xl border border-slate-200 bg-slate-50/80 py-1.5 pl-8 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-sky-400 focus:bg-white [&::-webkit-search-cancel-button]:hidden ${FOCUS_RING}`}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className={`absolute right-1.5 rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 ${FOCUS_RING}`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </form>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleFov}
              aria-pressed={showFov}
              title={showFov ? 'Hide camera FOV cones' : 'Show camera FOV cones'}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${FOCUS_RING} ${
                showFov
                  ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {showFov ? (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>FOV</span>
            </button>

            <button
              type="button"
              onClick={onAddCamera}
              aria-label="Add camera"
              className={`inline-flex items-center gap-1 rounded-xl border border-emerald-700 bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 ${FOCUS_RING}`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={onOpenPrivacy}
              aria-label="Privacy notice"
              title="Privacy notice"
              className={`inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {auth.isLoading ? (
              <button
                type="button"
                disabled
                aria-busy="true"
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-500"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Loading…</span>
              </button>
            ) : auth.isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <span
                  className="max-w-[8rem] truncate text-xs font-medium text-slate-700"
                  title={auth.user?.displayName || 'OSM User'}
                >
                  {auth.user?.displayName || 'OSM User'}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className={`inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 ${FOCUS_RING}`}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onLogin}
                title="Sign in with OpenStreetMap (OAuth 2.0) to add or edit cameras"
                className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter cameras by type"
          className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200/70 pt-2 pb-0.5"
        >
          {FILTER_OPTIONS.map(({ key, label }) => {
            const isActive = filter === key;
            const count = counts[key];
            const highlightMissing = key === 'missing_info' && !isActive && count > 0;

            return (
              <button
                key={key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setFilter(key)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition ${FOCUS_RING} ${
                  isActive
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : highlightMissing
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
