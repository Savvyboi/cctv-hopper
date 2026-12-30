import { useEffect, useId, useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, HelpCircle, Loader2, MapPin, X } from 'lucide-react';
import { CompassPicker } from '../Map/CompassPicker';
import { useAppStore } from '../../store/useAppStore';
import {
  resolveCameraType,
  type CameraMount,
  type CameraType,
  type SignageStatus,
  type SurveillanceNode,
  type SurveillanceZone,
} from '../../types/surveillance';
import { parseCameraDirection } from '../../utils/fov';

export interface CameraFormSubmitPayload {
  lat: number;
  lon: number;
  tags: Record<string, string | undefined>;
  comment: string;
}

export interface CameraFormProps {
  mode: 'add' | 'edit';
  initialNode?: SurveillanceNode;
  coords: { lat: number; lon: number } | null;
  onSubmit: (payload: CameraFormSubmitPayload) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

const CAMERA_TYPE_OPTIONS: ReadonlyArray<{ value: CameraType; label: string }> = [
  { value: 'fixed', label: 'Fixed' },
  { value: 'dome', label: 'Dome' },
  { value: 'panning', label: 'Panning (PTZ)' },
  { value: 'alpr', label: 'ALPR (License Plate)' },
  { value: 'unknown', label: 'Unknown' },
];

const CAMERA_MOUNT_OPTIONS: ReadonlyArray<{ value: CameraMount; label: string }> = [
  { value: 'pole', label: 'Pole' },
  { value: 'wall', label: 'Wall' },
  { value: 'street_lamp', label: 'Street Lamp' },
  { value: 'ceiling', label: 'Ceiling' },
  { value: 'unknown', label: 'Unknown' },
];

const ZONE_OPTIONS: ReadonlyArray<{ value: '' | SurveillanceZone; label: string }> = [
  { value: '', label: 'Unspecified' },
  { value: 'public', label: 'Public' },
  { value: 'town', label: 'Town' },
  { value: 'traffic', label: 'Traffic' },
  { value: 'entrance', label: 'Entrance' },
  { value: 'parking', label: 'Parking' },
];

const SIGNAGE_OPTIONS: ReadonlyArray<{
  value: SignageStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'yes',
    label: 'Visible',
    activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500',
  },
  {
    value: 'no',
    label: 'None',
    activeClass: 'border-rose-500 bg-rose-50 text-rose-900 ring-1 ring-rose-500',
  },
  {
    value: 'unknown',
    label: 'Unsure',
    activeClass: 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-500',
  },
];

const VALID_MOUNTS: ReadonlySet<string> = new Set(CAMERA_MOUNT_OPTIONS.map((o) => o.value));
const VALID_ZONES: ReadonlySet<string> = new Set(
  ZONE_OPTIONS.map((o) => o.value).filter((v) => v !== ''),
);

function getInitialCameraType(node?: SurveillanceNode): CameraType {
  return node ? resolveCameraType(node) : 'fixed';
}

function getInitialMount(node?: SurveillanceNode): CameraMount {
  const raw = node?.tags['camera:mount']?.trim().toLowerCase();
  return raw && VALID_MOUNTS.has(raw) ? (raw as CameraMount) : 'unknown';
}

function getInitialZone(node?: SurveillanceNode): '' | SurveillanceZone {
  const raw = node?.tags['surveillance:zone']?.trim().toLowerCase();
  return raw && VALID_ZONES.has(raw) ? (raw as SurveillanceZone) : '';
}

function getInitialSignage(node?: SurveillanceNode): SignageStatus {
  const raw = node?.tags['surveillance:signage']?.trim().toLowerCase();
  if (raw === 'yes') {
    return 'yes';
  }
  if (raw === 'no') {
    return 'no';
  }
  return 'unknown';
}

export function CameraForm({
  mode,
  initialNode,
  coords,
  onSubmit,
  onCancel,
  isSubmitting = false,
}: CameraFormProps) {
  const idPrefix = useId();
  const typeId = `${idPrefix}-type`;
  const mountId = `${idPrefix}-mount`;
  const zoneId = `${idPrefix}-zone`;
  const angleId = `${idPrefix}-angle`;
  const operatorId = `${idPrefix}-operator`;
  const noteId = `${idPrefix}-note`;
  const commentId = `${idPrefix}-comment`;

  const [cameraType, setCameraType] = useState<CameraType>(() =>
    getInitialCameraType(initialNode),
  );
  const [cameraMount, setCameraMount] = useState<CameraMount>(() =>
    getInitialMount(initialNode),
  );
  const [zone, setZone] = useState<'' | SurveillanceZone>(() => getInitialZone(initialNode));
  const [direction, setDirection] = useState<string>(
    () => initialNode?.tags['camera:direction']?.trim() ?? '',
  );
  const [angle, setAngle] = useState<string>(
    () => initialNode?.tags['camera:angle']?.trim() ?? '',
  );
  const [operator, setOperator] = useState<string>(
    () => initialNode?.tags['operator']?.trim() ?? '',
  );
  const [signage, setSignage] = useState<SignageStatus>(() =>
    getInitialSignage(initialNode),
  );
  const [note, setNote] = useState<string>(() => initialNode?.tags['note']?.trim() ?? '');
  const [comment, setComment] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Reset form fields if the target node or mode changes while mounted
  useEffect(() => {
    setCameraType(getInitialCameraType(initialNode));
    setCameraMount(getInitialMount(initialNode));
    setZone(getInitialZone(initialNode));
    setDirection(initialNode?.tags['camera:direction']?.trim() ?? '');
    setAngle(initialNode?.tags['camera:angle']?.trim() ?? '');
    setOperator(initialNode?.tags['operator']?.trim() ?? '');
    setSignage(getInitialSignage(initialNode));
    setNote(initialNode?.tags['note']?.trim() ?? '');
    setComment('');
    setError(null);
  }, [mode, initialNode?.id, initialNode?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !useAppStore.getState().privacyModalOpen) {
        event.preventDefault();
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  const defaultComment =
    mode === 'add'
      ? 'Add surveillance camera (CCTV Hopper)'
      : 'Update surveillance camera metadata (CCTV Hopper)';

  const heading =
    mode === 'add'
      ? 'Add Surveillance Camera'
      : initialNode
        ? `Edit Camera #${initialNode.id}`
        : 'Edit Camera';

  const isDirectionOptionalHint = cameraType === 'dome' || cameraType === 'panning';
  const isSubmitDisabled = isSubmitting || coords === null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (coords === null) {
      setError('Click on the map to place the camera pin before saving.');
      return;
    }

    if (
      !Number.isFinite(coords.lat) ||
      !Number.isFinite(coords.lon) ||
      coords.lat < -90 ||
      coords.lat > 90 ||
      coords.lon < -180 ||
      coords.lon > 180
    ) {
      setError('Invalid coordinates. Please reposition the camera pin on the map.');
      return;
    }

    const trimmedDirection = direction.trim();
    if (trimmedDirection !== '' && parseCameraDirection(trimmedDirection) === null) {
      setError(
        'Direction must be a bearing between 0° and 359° or a cardinal point (e.g. NE).',
      );
      return;
    }

    const existingSurveillanceType = initialNode?.tags['surveillance:type'];
    const resolvedSurveillanceType =
      cameraType === 'alpr'
        ? 'ALPR'
        : existingSurveillanceType && existingSurveillanceType.toLowerCase() !== 'alpr'
          ? existingSurveillanceType
          : 'camera';

    const existingMount = initialNode?.tags['camera:mount']?.trim();
    const resolvedMount =
      cameraMount !== 'unknown'
        ? cameraMount
        : existingMount && !VALID_MOUNTS.has(existingMount.toLowerCase())
          ? existingMount
          : undefined;

    const existingZone = initialNode?.tags['surveillance:zone']?.trim();
    const resolvedZone =
      zone !== ''
        ? zone
        : existingZone && !VALID_ZONES.has(existingZone.toLowerCase())
          ? existingZone
          : undefined;

    const tags: Record<string, string | undefined> = {
      'man_made': 'surveillance',
      'surveillance:type': resolvedSurveillanceType,
      'camera:type': cameraType === 'unknown' ? undefined : cameraType,
      'camera:mount': resolvedMount,
      'surveillance:zone': resolvedZone,
      'camera:direction': trimmedDirection || undefined,
      'camera:angle': angle.trim() || undefined,
      'operator': operator.trim() || undefined,
      'surveillance:signage': signage === 'unknown' ? undefined : signage,
      'note': note.trim() || undefined,
    };

    try {
      await onSubmit({
        lat: coords.lat,
        lon: coords.lon,
        tags,
        comment: comment.trim() || defaultComment,
      });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to save camera changes. Please try again.',
      );
    }
  };

  return (
    <aside
      aria-label={heading}
      className="fixed bottom-0 inset-x-0 z-30 max-h-[82vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white/95 text-slate-900 shadow-2xl backdrop-blur md:bottom-4 md:left-auto md:right-4 md:top-[116px] md:w-96 md:max-h-none md:rounded-2xl"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        {/* Mobile drag handle indicator */}
        <div className="flex justify-center pt-2.5 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        <header className="flex items-start justify-between gap-3 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {mode === 'add'
                ? 'Contribute a new public camera to OpenStreetMap.'
                : 'Update public OpenStreetMap surveillance tags.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close camera form"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="space-y-4 px-5 py-4">
          {/* Inline error banner */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Coordinates display */}
          {coords === null ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm font-medium text-amber-900"
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>Click on the map to drop the camera pin.</span>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  Location
                </span>
                <span className="font-mono text-xs font-medium text-slate-900">
                  {coords.lat.toFixed(6)}, {coords.lon.toFixed(6)}
                </span>
              </div>
              {mode === 'add' && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Click map or drag marker to reposition
                </p>
              )}
            </div>
          )}

          {/* Camera type & mount */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={typeId}
                className="block text-xs font-semibold text-slate-700"
              >
                Camera Type
              </label>
              <select
                id={typeId}
                value={cameraType}
                disabled={isSubmitting}
                onChange={(event) => setCameraType(event.target.value as CameraType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                {CAMERA_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={mountId}
                className="block text-xs font-semibold text-slate-700"
              >
                Mount
              </label>
              <select
                id={mountId}
                value={cameraMount}
                disabled={isSubmitting}
                onChange={(event) => setCameraMount(event.target.value as CameraMount)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                {CAMERA_MOUNT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Zone & tilt angle */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={zoneId}
                className="block text-xs font-semibold text-slate-700"
              >
                Zone
              </label>
              <select
                id={zoneId}
                value={zone}
                disabled={isSubmitting}
                onChange={(event) => setZone(event.target.value as '' | SurveillanceZone)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                {ZONE_OPTIONS.map((option) => (
                  <option key={option.value || 'unspecified'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={angleId}
                className="block text-xs font-semibold text-slate-700"
              >
                Tilt Angle
              </label>
              <input
                id={angleId}
                type="text"
                value={angle}
                disabled={isSubmitting}
                onChange={(event) => setAngle(event.target.value)}
                placeholder="Optional tilt angle"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Direction picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Direction</span>
              {isDirectionOptionalHint && (
                <span className="text-[11px] text-slate-500">
                  Optional for {cameraType} cameras
                </span>
              )}
            </div>
            <CompassPicker
              value={direction}
              onChange={setDirection}
              disabled={isSubmitting}
            />
          </div>

          {/* Operator */}
          <div>
            <label
              htmlFor={operatorId}
              className="block text-xs font-semibold text-slate-700"
            >
              Operator
            </label>
            <input
              id={operatorId}
              type="text"
              value={operator}
              disabled={isSubmitting}
              onChange={(event) => setOperator(event.target.value)}
              placeholder="e.g. City Council, Transport Authority"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
          </div>

          {/* Signage segmented radio group */}
          <fieldset disabled={isSubmitting}>
            <legend className="text-xs font-semibold text-slate-700">
              Surveillance Signage
            </legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {SIGNAGE_OPTIONS.map((option) => {
                const isChecked = signage === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition focus-within:ring-2 focus-within:ring-sky-500 ${
                      isSubmitting ? 'cursor-not-allowed opacity-60' : ''
                    } ${
                      isChecked
                        ? option.activeClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${idPrefix}-signage`}
                      value={option.value}
                      checked={isChecked}
                      onChange={() => setSignage(option.value)}
                      className="sr-only"
                    />
                    {option.value === 'yes' && (
                      <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {option.value === 'no' && (
                      <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {option.value === 'unknown' && (
                      <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Note */}
          <div>
            <label
              htmlFor={noteId}
              className="block text-xs font-semibold text-slate-700"
            >
              Note
            </label>
            <textarea
              id={noteId}
              rows={2}
              value={note}
              disabled={isSubmitting}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional public observations (e.g. facing crosswalk)"
              className="mt-1 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
          </div>

          {/* Changeset comment */}
          <div>
            <label
              htmlFor={commentId}
              className="block text-xs font-semibold text-slate-700"
            >
              Changeset Comment
            </label>
            <input
              id={commentId}
              type="text"
              value={comment}
              disabled={isSubmitting}
              onChange={(event) => setComment(event.target.value)}
              placeholder={defaultComment}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
          </div>
        </div>

        {/* Sticky footer actions */}
        <footer className="sticky bottom-0 z-10 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:pb-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitDisabled}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{mode === 'add' ? 'Create Camera' : 'Save Camera'}</span>
          </button>
        </footer>
      </form>
    </aside>
  );
}
