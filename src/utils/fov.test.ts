import { area, centroid } from '@turf/turf';
import { describe, expect, it } from 'vitest';
import type { SurveillanceNode } from '../types/surveillance';
import {
  buildCameraGeoJson,
  DEFAULT_FOV_APERTURE_DEG,
  DEFAULT_FOV_RADIUS_METERS,
  DEFAULT_OMNI_RADIUS_METERS,
  generateFovFeature,
  parseCameraDirection,
} from './fov';

const BASE_LAT = 52.52;
const BASE_LON = 13.405;

function makeCamera(
  id: number,
  extraTags: Partial<SurveillanceNode['tags']> = {},
): SurveillanceNode {
  return {
    id,
    version: 1,
    lat: BASE_LAT,
    lon: BASE_LON,
    tags: {
      man_made: 'surveillance',
      'surveillance:type': 'camera',
      'camera:type': 'fixed',
      ...extraTags,
    },
  };
}

const EXPECTED_SECTOR_AREA =
  Math.PI * DEFAULT_FOV_RADIUS_METERS ** 2 * (DEFAULT_FOV_APERTURE_DEG / 360);
const EXPECTED_CIRCLE_AREA = Math.PI * DEFAULT_OMNI_RADIUS_METERS ** 2;

describe('parseCameraDirection', () => {
  it('parses numeric bearings including floats, units, and whitespace', () => {
    expect(parseCameraDirection('0')).toBe(0);
    expect(parseCameraDirection('90')).toBe(90);
    expect(parseCameraDirection('180')).toBe(180);
    expect(parseCameraDirection('270')).toBe(270);
    expect(parseCameraDirection('350')).toBe(350);
    expect(parseCameraDirection('360')).toBe(0);
    expect(parseCameraDirection('45°')).toBe(45);
    expect(parseCameraDirection(' 123.5 ')).toBe(123.5);
    expect(parseCameraDirection('90deg')).toBe(90);
    expect(parseCameraDirection('22.5 DEG')).toBe(22.5);
    expect(parseCameraDirection('0.0')).toBe(0);
  });

  it('rejects invalid, out-of-range, and empty direction strings', () => {
    expect(parseCameraDirection(undefined)).toBeNull();
    expect(parseCameraDirection('')).toBeNull();
    expect(parseCameraDirection('   ')).toBeNull();
    expect(parseCameraDirection('invalid')).toBeNull();
    expect(parseCameraDirection('abc')).toBeNull();
    expect(parseCameraDirection('N/A')).toBeNull();
    expect(parseCameraDirection('-10')).toBeNull();
    expect(parseCameraDirection('400')).toBeNull();
    expect(parseCameraDirection('360.1')).toBeNull();
    expect(parseCameraDirection('NaN')).toBeNull();
    expect(parseCameraDirection('360deg!')).toBeNull();
  });

  it('parses all 16 cardinal and intercardinal strings case-insensitively', () => {
    const cases: ReadonlyArray<readonly [string, number]> = [
      ['N', 0],
      ['NNE', 22.5],
      ['NE', 45],
      ['ENE', 67.5],
      ['E', 90],
      ['ESE', 112.5],
      ['SE', 135],
      ['SSE', 157.5],
      ['S', 180],
      ['SSW', 202.5],
      ['SW', 225],
      ['WSW', 247.5],
      ['W', 270],
      ['WNW', 292.5],
      ['NW', 315],
      ['NNW', 337.5],
    ];

    for (const [label, expected] of cases) {
      expect(parseCameraDirection(label)).toBe(expected);
      expect(parseCameraDirection(label.toLowerCase())).toBe(expected);
      expect(parseCameraDirection(`  ${label[0].toLowerCase()}${label.slice(1)}  `)).toBe(expected);
    }
  });
});

describe('generateFovFeature', () => {
  it('generates directional sector polygons (~641 m²) for fixed and alpr cameras', () => {
    const fixed = makeCamera(1, { 'camera:type': 'fixed', 'camera:direction': '90' });
    const alpr = makeCamera(2, { 'surveillance:type': 'ALPR', 'camera:direction': '180' });

    const fixedFov = generateFovFeature(fixed, true);
    const alprFov = generateFovFeature(alpr, false);

    expect(fixedFov.properties).toEqual({
      id: 1,
      cameraType: 'fixed',
      isDirectional: true,
      selected: true,
    });
    expect(alprFov.properties).toEqual({
      id: 2,
      cameraType: 'alpr',
      isDirectional: true,
      selected: false,
    });

    const fixedArea = area(fixedFov);
    const alprArea = area(alprFov);
    expect(fixedArea).toBeGreaterThan(600);
    expect(fixedArea).toBeLessThan(680);
    expect(fixedArea).toBeCloseTo(EXPECTED_SECTOR_AREA, -1);
    expect(alprArea).toBeCloseTo(EXPECTED_SECTOR_AREA, -1);
  });

  it('wraps correctly around North without flipping to the reflex polygon', () => {
    for (const dir of ['0', 'N', '350', '10', '359']) {
      const fov = generateFovFeature(makeCamera(10, { 'camera:direction': dir }));
      const [lon, lat] = centroid(fov).geometry.coordinates;
      const sectorArea = area(fov);

      expect(fov.properties.isDirectional).toBe(true);
      expect(lat).toBeGreaterThan(BASE_LAT);
      expect(Math.abs(lon - BASE_LON)).toBeLessThan(0.0005);
      expect(sectorArea).toBeGreaterThan(600);
      expect(sectorArea).toBeLessThan(680);
    }
  });

  it('orients East, South, and West sectors in the expected direction', () => {
    for (const dir of ['90', 'E']) {
      const [lon, lat] = centroid(generateFovFeature(makeCamera(20, { 'camera:direction': dir }))).geometry.coordinates;
      expect(lon).toBeGreaterThan(BASE_LON);
      expect(Math.abs(lat - BASE_LAT)).toBeLessThan(0.0001);
    }

    for (const dir of ['180', 'S']) {
      const [lon, lat] = centroid(generateFovFeature(makeCamera(21, { 'camera:direction': dir }))).geometry.coordinates;
      expect(lat).toBeLessThan(BASE_LAT);
      expect(Math.abs(lon - BASE_LON)).toBeLessThan(0.0001);
    }

    for (const dir of ['270', 'W']) {
      const [lon, lat] = centroid(generateFovFeature(makeCamera(22, { 'camera:direction': dir }))).geometry.coordinates;
      expect(lon).toBeLessThan(BASE_LON);
      expect(Math.abs(lat - BASE_LAT)).toBeLessThan(0.0001);
    }
  });

  it('falls back to 360° circles (~1963 m²) for dome, panning, unknown, or missing direction', () => {
    const cases: SurveillanceNode[] = [
      makeCamera(30, { 'camera:type': 'dome', 'camera:direction': '90' }),
      makeCamera(31, { 'camera:type': 'panning', 'camera:direction': '180' }),
      makeCamera(32, { 'camera:type': 'unknown', 'camera:direction': '0' }),
      makeCamera(33, { 'camera:type': 'fixed' }),
      makeCamera(34, { 'camera:type': 'fixed', 'camera:direction': 'not-a-bearing' }),
    ];

    for (const node of cases) {
      const fov = generateFovFeature(node);
      const circleArea = area(fov);

      expect(fov.properties.isDirectional).toBe(false);
      // 32-gon inscribed in a 25 m circle is ~1951 m², within 1% of π * 25² ≈ 1963.5 m².
      expect(circleArea).toBeGreaterThan(1920);
      expect(circleArea).toBeLessThan(EXPECTED_CIRCLE_AREA + 20);
    }
  });
});

describe('buildCameraGeoJson', () => {
  it('returns matching point and FOV feature collections with accurate properties', () => {
    const nodes: SurveillanceNode[] = [
      makeCamera(101, {
        'camera:type': 'fixed',
        'camera:direction': '45',
        operator: 'City Transit',
        'surveillance:signage': 'yes',
      }),
      makeCamera(102, {
        'camera:type': 'dome',
        'surveillance:signage': 'no',
      }),
      makeCamera(103, {
        'surveillance:type': 'ALPR',
        operator: '   ',
      }),
    ];

    const { points, fovs } = buildCameraGeoJson(nodes, 102);

    expect(points.type).toBe('FeatureCollection');
    expect(fovs.type).toBe('FeatureCollection');
    expect(points.features).toHaveLength(3);
    expect(fovs.features).toHaveLength(3);

    expect(points.features[0].properties).toEqual({
      id: 101,
      cameraType: 'fixed',
      hasOperator: true,
      signage: 'yes',
      selected: false,
    });
    expect(points.features[1].properties).toEqual({
      id: 102,
      cameraType: 'dome',
      hasOperator: false,
      signage: 'no',
      selected: true,
    });
    expect(points.features[2].properties).toEqual({
      id: 103,
      cameraType: 'alpr',
      hasOperator: false,
      signage: 'unknown',
      selected: false,
    });

    expect(fovs.features.map((f) => f.properties.selected)).toEqual([false, true, false]);
    expect(points.features[0].geometry.coordinates).toEqual([BASE_LON, BASE_LAT]);
  });
});
