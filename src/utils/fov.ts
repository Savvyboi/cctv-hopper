import { circle, sector } from '@turf/turf';
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import {
  resolveCameraType,
  type CameraPointProperties,
  type FovFeatureProperties,
  type SignageStatus,
  type SurveillanceNode,
} from '../types/surveillance';

export const DEFAULT_FOV_RADIUS_METERS = 35;
export const DEFAULT_FOV_APERTURE_DEG = 60;
export const DEFAULT_OMNI_RADIUS_METERS = 25;

const FOV_STEPS = 32;

const CARDINAL_BEARINGS: Readonly<Record<string, number>> = {
  N: 0,
  NNE: 22.5,
  NE: 45,
  ENE: 67.5,
  E: 90,
  ESE: 112.5,
  SE: 135,
  SSE: 157.5,
  S: 180,
  SSW: 202.5,
  SW: 225,
  WSW: 247.5,
  W: 270,
  WNW: 292.5,
  NW: 315,
  NNW: 337.5,
};

const NUMERIC_DIRECTION_RE = /^([+-]?\d+(?:\.\d+)?)(?:\s*(?:°|deg))?$/i;

function normalizeAngle360(angle: number): number {
  const normalized = angle % 360;
  return normalized < 0 ? normalized + 360 : normalized;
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

export function parseCameraDirection(raw?: string): number | null {
  if (raw === undefined) {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const cardinal = CARDINAL_BEARINGS[trimmed.toUpperCase()];
  if (cardinal !== undefined) {
    return cardinal;
  }

  const match = NUMERIC_DIRECTION_RE.exec(trimmed);
  if (match === null) {
    return null;
  }

  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value < 0 || value > 360) {
    return null;
  }

  if (value === 0 || value === 360) {
    return 0;
  }

  return value;
}

export function generateFovFeature(
  node: SurveillanceNode,
  selected = false,
): Feature<Polygon, FovFeatureProperties> {
  const cameraType = resolveCameraType(node);
  const direction = parseCameraDirection(node.tags['camera:direction']);
  const center: [number, number] = [node.lon, node.lat];

  if ((cameraType === 'fixed' || cameraType === 'alpr') && direction !== null) {
    const halfAperture = DEFAULT_FOV_APERTURE_DEG / 2;
    const bearing1 = normalizeAngle360(direction - halfAperture);
    const bearing2 = normalizeAngle360(direction + halfAperture);
    const properties: FovFeatureProperties = {
      id: node.id,
      cameraType,
      isDirectional: true,
      selected,
    };
    const feature = sector(center, DEFAULT_FOV_RADIUS_METERS, bearing1, bearing2, {
      units: 'meters',
      steps: FOV_STEPS,
      properties,
    });

    return {
      type: 'Feature',
      geometry: feature.geometry,
      properties,
    };
  }

  const properties: FovFeatureProperties = {
    id: node.id,
    cameraType,
    isDirectional: false,
    selected,
  };
  const feature = circle(center, DEFAULT_OMNI_RADIUS_METERS, {
    units: 'meters',
    steps: FOV_STEPS,
    properties,
  });

  return {
    type: 'Feature',
    geometry: feature.geometry,
    properties,
  };
}

export function buildCameraGeoJson(
  nodes: SurveillanceNode[],
  selectedCameraId: number | null,
): {
  points: FeatureCollection<Point, CameraPointProperties>;
  fovs: FeatureCollection<Polygon, FovFeatureProperties>;
} {
  const points: Feature<Point, CameraPointProperties>[] = [];
  const fovs: Feature<Polygon, FovFeatureProperties>[] = [];

  for (const node of nodes) {
    const selected = node.id === selectedCameraId;
    const cameraType = resolveCameraType(node);

    points.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [node.lon, node.lat],
      },
      properties: {
        id: node.id,
        cameraType,
        hasOperator: Boolean(node.tags['operator']?.trim()),
        signage: normalizeSignage(node.tags['surveillance:signage']),
        selected,
      },
    });

    fovs.push(generateFovFeature(node, selected));
  }

  return {
    points: {
      type: 'FeatureCollection',
      features: points,
    },
    fovs: {
      type: 'FeatureCollection',
      features: fovs,
    },
  };
}
