import type { FeatureCollection, Point, Polygon } from 'geojson';
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
} from 'maplibre-gl';
import type {
  CameraPointProperties,
  CameraType,
  FovFeatureProperties,
  SurveillanceNode,
} from '../../types/surveillance';
import { buildCameraGeoJson } from '../../utils/fov';

export const FOV_SOURCE_ID = 'cameras-fov';
export const POINTS_SOURCE_ID = 'cameras-points';
export const FOV_FILL_LAYER_ID = 'fov-cones';
export const FOV_OUTLINE_LAYER_ID = 'fov-cones-outline';
export const CAMERA_HALO_LAYER_ID = 'camera-nodes-halo';
export const CAMERA_LAYER_ID = 'camera-nodes';

export const CAMERA_TYPE_COLORS: Record<CameraType, string> = {
  alpr: '#ef4444',
  fixed: '#f59e0b',
  dome: '#3b82f6',
  panning: '#8b5cf6',
  unknown: '#64748b',
};

const CAMERA_TYPE_COLOR_EXPRESSION: ExpressionSpecification = [
  'match',
  ['get', 'cameraType'],
  'alpr',
  CAMERA_TYPE_COLORS.alpr,
  'fixed',
  CAMERA_TYPE_COLORS.fixed,
  'dome',
  CAMERA_TYPE_COLORS.dome,
  'panning',
  CAMERA_TYPE_COLORS.panning,
  CAMERA_TYPE_COLORS.unknown,
];

const EMPTY_FOV_COLLECTION: FeatureCollection<Polygon, FovFeatureProperties> = {
  type: 'FeatureCollection',
  features: [],
};

const EMPTY_POINT_COLLECTION: FeatureCollection<Point, CameraPointProperties> = {
  type: 'FeatureCollection',
  features: [],
};

function hasCameraSources(map: MapLibreMap): boolean {
  return Boolean(map.getSource(FOV_SOURCE_ID) && map.getSource(POINTS_SOURCE_ID));
}

export function ensureCameraLayers(map: MapLibreMap): void {
  if (!map.getSource(FOV_SOURCE_ID)) {
    map.addSource(FOV_SOURCE_ID, {
      type: 'geojson',
      data: EMPTY_FOV_COLLECTION,
    });
  }

  if (!map.getSource(POINTS_SOURCE_ID)) {
    map.addSource(POINTS_SOURCE_ID, {
      type: 'geojson',
      data: EMPTY_POINT_COLLECTION,
    });
  }

  // Layers are added strictly bottom-to-top so FOV cones stay beneath camera pins.
  if (!map.getLayer(FOV_FILL_LAYER_ID)) {
    map.addLayer({
      id: FOV_FILL_LAYER_ID,
      type: 'fill',
      source: FOV_SOURCE_ID,
      paint: {
        'fill-color': CAMERA_TYPE_COLOR_EXPRESSION,
        'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.38, 0.22],
      },
    });
  }

  if (!map.getLayer(FOV_OUTLINE_LAYER_ID)) {
    map.addLayer({
      id: FOV_OUTLINE_LAYER_ID,
      type: 'line',
      source: FOV_SOURCE_ID,
      paint: {
        'line-color': CAMERA_TYPE_COLOR_EXPRESSION,
        'line-width': ['case', ['boolean', ['get', 'selected'], false], 2.5, 1.5],
        'line-opacity': 0.65,
      },
    });
  }

  if (!map.getLayer(CAMERA_HALO_LAYER_ID)) {
    map.addLayer({
      id: CAMERA_HALO_LAYER_ID,
      type: 'circle',
      source: POINTS_SOURCE_ID,
      filter: ['==', ['get', 'id'], -1],
      paint: {
        'circle-radius': 14,
        'circle-color': 'rgba(56, 189, 248, 0.28)',
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#ffffff',
      },
    });
  }

  if (!map.getLayer(CAMERA_LAYER_ID)) {
    map.addLayer({
      id: CAMERA_LAYER_ID,
      type: 'circle',
      source: POINTS_SOURCE_ID,
      paint: {
        'circle-color': CAMERA_TYPE_COLOR_EXPRESSION,
        'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 9, 7],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    });
  }
}

export function updateCameraLayerData(
  map: MapLibreMap,
  nodes: SurveillanceNode[],
  selectedCameraId: number | null,
): void {
  if (!map.isStyleLoaded() && !hasCameraSources(map)) {
    return;
  }

  ensureCameraLayers(map);

  const fovSource = map.getSource<GeoJSONSource>(FOV_SOURCE_ID);
  const pointsSource = map.getSource<GeoJSONSource>(POINTS_SOURCE_ID);
  if (!fovSource || !pointsSource) {
    return;
  }

  const { points, fovs } = buildCameraGeoJson(nodes, selectedCameraId);

  fovSource.setData(fovs);
  pointsSource.setData(points);

  if (map.getLayer(CAMERA_HALO_LAYER_ID)) {
    map.setFilter(CAMERA_HALO_LAYER_ID, ['==', ['get', 'id'], selectedCameraId ?? -1]);
  }
}

export function setFovVisibility(map: MapLibreMap, visible: boolean): void {
  const visibility = visible ? 'visible' : 'none';

  if (map.getLayer(FOV_FILL_LAYER_ID)) {
    map.setLayoutProperty(FOV_FILL_LAYER_ID, 'visibility', visibility);
  }

  if (map.getLayer(FOV_OUTLINE_LAYER_ID)) {
    map.setLayoutProperty(FOV_OUTLINE_LAYER_ID, 'visibility', visibility);
  }
}
