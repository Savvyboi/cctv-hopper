export type CameraType = 'fixed' | 'dome' | 'panning' | 'alpr' | 'unknown';

export type CameraMount = 'pole' | 'wall' | 'street_lamp' | 'ceiling' | 'unknown';

export type SurveillanceZone = 'town' | 'traffic' | 'entrance' | 'parking' | 'public';

export type SignageStatus = 'yes' | 'no' | 'unknown';

export interface SurveillanceNode {
  id: number;
  version: number;
  lat: number;
  lon: number;
  tags: {
    'man_made': 'surveillance';
    'surveillance:type'?: 'camera' | 'ALPR' | 'gunshot_detector';
    'surveillance:zone'?: SurveillanceZone;
    'camera:type'?: CameraType;
    'camera:mount'?: CameraMount;
    'camera:direction'?: string;
    'camera:angle'?: string;
    'operator'?: string;
    'check_date'?: string;
    'surveillance:signage'?: SignageStatus;
    'note'?: string;
    [key: string]: string | undefined;
  };
}

export type CameraFilter = 'all' | 'fixed' | 'dome' | 'alpr' | 'missing_info';

export interface BoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface FovFeatureProperties {
  id: number;
  cameraType: CameraType;
  isDirectional: boolean;
  selected: boolean;
}

export interface CameraPointProperties {
  id: number;
  cameraType: CameraType;
  hasOperator: boolean;
  signage: SignageStatus;
  selected: boolean;
}

export interface OsmUser {
  id: string;
  displayName: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

const COORDINATE_PAIR_RE = /^[+-]?\d+(?:\.\d+)?(?:\s*,\s*|\s+)[+-]?\d+(?:\.\d+)?$/;

function looksLikeCoordinatesQuery(normalizedQuery: string): boolean {
  return normalizedQuery.includes('#map=') || COORDINATE_PAIR_RE.test(normalizedQuery);
}

export function resolveCameraType(node: SurveillanceNode): CameraType {
  const surveillanceType = node.tags['surveillance:type']?.trim().toLowerCase();
  const cameraType = node.tags['camera:type']?.trim().toLowerCase();

  if (surveillanceType === 'alpr' || cameraType === 'alpr') {
    return 'alpr';
  }

  if (cameraType === 'fixed' || cameraType === 'dome' || cameraType === 'panning') {
    return cameraType;
  }

  return 'unknown';
}

export function isMissingTransparencyInfo(node: SurveillanceNode): boolean {
  const operator = node.tags['operator']?.trim();
  const signage = node.tags['surveillance:signage'];

  return !operator || !signage || signage === 'unknown';
}

export function filterCameras(
  cameras: SurveillanceNode[],
  filter: CameraFilter,
  searchQuery: string,
): SurveillanceNode[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const applyTextSearch = normalizedQuery.length > 0 && !looksLikeCoordinatesQuery(normalizedQuery);

  return cameras.filter((node) => {
    const resolvedType = resolveCameraType(node);

    if (filter === 'missing_info') {
      if (!isMissingTransparencyInfo(node)) {
        return false;
      }
    } else if (filter !== 'all' && resolvedType !== filter) {
      return false;
    }

    if (!applyTextSearch) {
      return true;
    }

    const candidates: ReadonlyArray<string | undefined> = [
      node.tags['operator'],
      node.tags['note'],
      resolvedType,
      String(node.id),
      node.tags['surveillance:zone'],
      node.tags['camera:mount'],
      node.tags['surveillance:type'],
    ];

    return candidates.some((value) => value !== undefined && value.toLowerCase().includes(normalizedQuery));
  });
}
