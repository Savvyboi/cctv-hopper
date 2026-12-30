import { useCallback, useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { Compass, RotateCcw } from 'lucide-react';
import { useDeviceCompass } from '../../hooks/useDeviceCompass';
import { parseCameraDirection } from '../../utils/fov';

export interface CompassPickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const DIAL_SIZE = 160;
const CENTER = DIAL_SIZE / 2;
const OUTER_RADIUS = 58;
const FOV_RADIUS = 48;
const FOV_HALF_APERTURE_DEG = 30;
const LABEL_RADIUS = 70;

const CARDINAL_PRESETS: ReadonlyArray<{ label: string; deg: number }> = [
  { label: 'N', deg: 0 },
  { label: 'NE', deg: 45 },
  { label: 'E', deg: 90 },
  { label: 'SE', deg: 135 },
  { label: 'S', deg: 180 },
  { label: 'SW', deg: 225 },
  { label: 'W', deg: 270 },
  { label: 'NW', deg: 315 },
];

const DIAL_CARDINALS: ReadonlyArray<{ label: string; deg: number; emphasis?: boolean }> = [
  { label: 'N', deg: 0, emphasis: true },
  { label: 'E', deg: 90 },
  { label: 'S', deg: 180 },
  { label: 'W', deg: 270 },
];

const TICK_DEGREES: ReadonlyArray<number> = Array.from({ length: 24 }, (_, idx) => idx * 15);

function normalizeDegrees(deg: number): number {
  const rounded = Math.round(deg);
  return ((rounded % 360) + 360) % 360;
}

function polarToCartesian(deg: number, radius: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: CENTER + radius * Math.sin(rad),
    y: CENTER - radius * Math.cos(rad),
  };
}

function buildFovSectorPath(bearingDeg: number): string {
  const start = polarToCartesian(bearingDeg - FOV_HALF_APERTURE_DEG, FOV_RADIUS);
  const end = polarToCartesian(bearingDeg + FOV_HALF_APERTURE_DEG, FOV_RADIUS);
  return `M ${CENTER} ${CENTER} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${FOV_RADIUS} ${FOV_RADIUS} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function getCardinalName(deg: number): string {
  const index = Math.round(normalizeDegrees(deg) / 45) % CARDINAL_PRESETS.length;
  return CARDINAL_PRESETS[index].label;
}

export function CompassPicker({ value, onChange, disabled = false }: CompassPickerProps) {
  const inputId = useId();
  const compassErrorId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const lastSyncedHeadingRef = useRef<number | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const {
    heading: deviceHeading,
    isActive: isCompassActive,
    isSupported: isCompassSupported,
    error: compassError,
    start: startCompass,
    stop: stopCompass,
  } = useDeviceCompass();

  useEffect(() => {
    if (disabled && isCompassActive) {
      stopCompass();
    }
  }, [disabled, isCompassActive, stopCompass]);

  useEffect(() => {
    if (!isCompassActive || deviceHeading === null || disabled) {
      if (!isCompassActive) {
        lastSyncedHeadingRef.current = null;
      }
      return;
    }

    const rounded = normalizeDegrees(deviceHeading);
    if (lastSyncedHeadingRef.current !== rounded) {
      lastSyncedHeadingRef.current = rounded;
      onChangeRef.current(String(rounded));
    }
  }, [isCompassActive, deviceHeading, disabled]);

  const parsedDirection = parseCameraDirection(value || undefined);
  const bearing = parsedDirection !== null ? normalizeDegrees(parsedDirection) : null;

  const updateFromPointerEvent = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      const svg = svgRef.current;
      if (!svg || disabled) {
        return;
      }

      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;

      if (Math.hypot(dx, dy) < 4) {
        return;
      }

      const angleDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      onChange(String(normalizeDegrees(angleDeg)));
    },
    [disabled, onChange],
  );

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (disabled) {
      return;
    }
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    isDraggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointerEvent(event);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!isDraggingRef.current || disabled) {
      return;
    }
    updateFromPointerEvent(event);
  };

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleDialKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (disabled) {
      return;
    }

    const step = event.shiftKey ? 15 : 1;
    const current = bearing ?? 0;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        onChange(String(normalizeDegrees(current + step)));
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        onChange(String(normalizeDegrees(current - step)));
        break;
      case 'Home':
        event.preventDefault();
        onChange('0');
        break;
      case 'End':
        event.preventDefault();
        onChange('359');
        break;
      case 'Backspace':
      case 'Delete':
        event.preventDefault();
        onChange('');
        break;
      default:
        break;
    }
  };

  const handleDegreeInputChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      onChange('');
      return;
    }

    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) {
      return;
    }

    if (numeric === 360) {
      onChange('0');
      return;
    }

    const clamped = Math.max(0, Math.min(359, Math.round(numeric)));
    onChange(String(clamped));
  };

  const handleCompassToggle = () => {
    if (disabled || !isCompassSupported) {
      return;
    }
    if (isCompassActive) {
      stopCompass();
    } else {
      void startCompass();
    }
  };

  const pointerTip = bearing !== null ? polarToCartesian(bearing, FOV_RADIUS + 2) : null;
  const arrowHeadLeft =
    bearing !== null ? polarToCartesian(bearing - 16, FOV_RADIUS - 10) : null;
  const arrowHeadRight =
    bearing !== null ? polarToCartesian(bearing + 16, FOV_RADIUS - 10) : null;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        {/* Interactive SVG Compass Dial */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Camera facing direction compass dial"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={bearing ?? undefined}
          aria-valuetext={
            bearing !== null ? `${bearing} degrees (${getCardinalName(bearing)})` : 'Not set'
          }
          aria-disabled={disabled || undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleDialKeyDown}
          className={`h-40 w-40 shrink-0 touch-none select-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'
          }`}
        >
          {/* Dial background */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RADIUS}
            fill="#ffffff"
            stroke="#cbd5e1"
            strokeWidth={1.5}
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={FOV_RADIUS * 0.5}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={1}
            strokeDasharray="2 3"
          />

          {/* Tick marks */}
          {TICK_DEGREES.map((deg) => {
            const isCardinal = deg % 90 === 0;
            const isIntercardinal = deg % 45 === 0;
            const innerR = isCardinal
              ? OUTER_RADIUS - 7
              : isIntercardinal
                ? OUTER_RADIUS - 5
                : OUTER_RADIUS - 3;
            const start = polarToCartesian(deg, innerR);
            const end = polarToCartesian(deg, OUTER_RADIUS);
            return (
              <line
                key={deg}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke={isCardinal ? '#475569' : '#94a3b8'}
                strokeWidth={isCardinal ? 1.75 : 1}
              />
            );
          })}

          {/* 60° FOV sector preview */}
          {bearing !== null && (
            <path
              d={buildFovSectorPath(bearing)}
              fill="rgba(245, 158, 11, 0.28)"
              stroke="#d97706"
              strokeWidth={1.5}
            />
          )}

          {/* Pointer ray & arrowhead */}
          {bearing !== null && pointerTip && arrowHeadLeft && arrowHeadRight && (
            <g>
              <line
                x1={CENTER}
                y1={CENTER}
                x2={pointerTip.x}
                y2={pointerTip.y}
                stroke="#b45309"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <polygon
                points={`${pointerTip.x.toFixed(2)},${pointerTip.y.toFixed(2)} ${arrowHeadLeft.x.toFixed(2)},${arrowHeadLeft.y.toFixed(2)} ${arrowHeadRight.x.toFixed(2)},${arrowHeadRight.y.toFixed(2)}`}
                fill="#b45309"
              />
            </g>
          )}

          {/* Center dot */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={4.5}
            fill={bearing !== null ? '#d97706' : '#94a3b8'}
            stroke="#ffffff"
            strokeWidth={1.5}
          />

          {/* Cardinal labels */}
          {DIAL_CARDINALS.map(({ label, deg, emphasis }) => {
            const pos = polarToCartesian(deg, LABEL_RADIUS);
            return (
              <text
                key={label}
                x={pos.x}
                y={pos.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={emphasis ? 11.5 : 10.5}
                fontWeight={emphasis ? 700 : 600}
                fill={emphasis ? '#b45309' : '#475569'}
              >
                {label}
              </text>
            );
          })}
        </svg>

        {/* Numeric input & controls */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-2.5">
          <div>
            <label htmlFor={inputId} className="block text-xs font-medium text-slate-600">
              Bearing (0°–359°)
            </label>
            <div className="mt-1 flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  id={inputId}
                  type="number"
                  min={0}
                  max={359}
                  step={1}
                  inputMode="numeric"
                  disabled={disabled}
                  value={bearing !== null ? String(bearing) : ''}
                  onChange={(event) => handleDegreeInputChange(event.target.value)}
                  placeholder="0–359"
                  aria-label="Camera direction in degrees"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-6 font-mono text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                >
                  °
                </span>
              </div>
              <button
                type="button"
                disabled={disabled || value.trim() === ''}
                onClick={() => onChange('')}
                aria-label="Clear camera direction"
                title="Clear direction (unknown / 360°)"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {bearing !== null
                ? `Facing ${bearing}° (${getCardinalName(bearing)}) · 60° FOV preview`
                : 'Drag the dial or pick a preset.'}
            </p>
          </div>

          {/* Phone compass toggle */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={handleCompassToggle}
              disabled={disabled || !isCompassSupported}
              aria-pressed={isCompassActive}
              aria-describedby={compassError || !isCompassSupported ? compassErrorId : undefined}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                isCompassActive
                  ? 'border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200/80'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Compass
                className={`h-3.5 w-3.5 ${isCompassActive ? 'animate-pulse text-amber-700' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              <span>{isCompassActive ? 'Stop Compass' : 'Use Phone Compass'}</span>
            </button>

            {compassError && (
              <p id={compassErrorId} role="alert" className="text-[11px] leading-snug text-rose-600">
                {compassError}
              </p>
            )}
            {!compassError && !isCompassSupported && (
              <p id={compassErrorId} className="text-[11px] leading-snug text-slate-500">
                Phone compass not supported on this device.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 8-way cardinal preset buttons */}
      <div
        role="group"
        aria-label="Cardinal direction presets"
        className="grid grid-cols-8 gap-1"
      >
        {CARDINAL_PRESETS.map(({ label, deg }) => {
          const isSelected = bearing === deg;
          return (
            <button
              key={label}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={`${label} (${deg} degrees)`}
              onClick={() => onChange(String(deg))}
              className={`rounded-md border px-1 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                isSelected
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
