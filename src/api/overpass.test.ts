import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoundingBox } from '../types/surveillance';
import {
  buildOverpassQuery,
  CACHE_TTL_MS,
  clearOverpassCache,
  fetchCamerasInBbox,
  isBboxCached,
  OverpassError,
  parseOverpassResponse,
  recordCachedBbox,
} from './overpass';

const BBOX: BoundingBox = {
  south: 52.5,
  west: 13.38,
  north: 52.54,
  east: 13.43,
};

const SUB_BBOX: BoundingBox = {
  south: 52.51,
  west: 13.39,
  north: 52.53,
  east: 13.42,
};

const SAMPLE_RESPONSE = {
  elements: [
    {
      type: 'node',
      id: 1001,
      version: 7,
      lat: 52.52,
      lon: 13.405,
      tags: {
        man_made: 'surveillance',
        'camera:type': 'fixed',
        'camera:direction': 'NNE',
        operator: 'Transit Authority',
        custom_tag: 'keep-me',
        non_string: 42,
      },
    },
    {
      type: 'node',
      id: 1002,
      lat: 52.521,
      lon: 13.406,
      tags: {
        man_made: 'surveillance',
      },
    },
    {
      type: 'way',
      id: 2001,
      lat: 52.52,
      lon: 13.405,
      tags: { man_made: 'surveillance' },
    },
    {
      type: 'node',
      id: 1003,
      lat: 52.52,
      lon: 13.405,
      tags: { man_made: 'mast' },
    },
    {
      type: 'node',
      id: 'bad-id',
      lat: 52.52,
      lon: 13.405,
      tags: { man_made: 'surveillance' },
    },
    {
      type: 'node',
      id: 1004,
      lat: Number.NaN,
      lon: 13.405,
      tags: { man_made: 'surveillance' },
    },
    null,
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorResponse(status: number, headers?: Record<string, string>): Response {
  return new Response(`Error ${status}`, { status, headers });
}

describe('buildOverpassQuery', () => {
  it('builds a valid Overpass QL query with out meta', () => {
    expect(buildOverpassQuery(BBOX)).toBe(
      '[out:json][timeout:25];\nnode["man_made"="surveillance"](52.5,13.38,52.54,13.43);\nout meta;',
    );
  });
});

describe('parseOverpassResponse', () => {
  it('preserves version and arbitrary string tags while skipping malformed elements', () => {
    const nodes = parseOverpassResponse(SAMPLE_RESPONSE);

    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toEqual({
      id: 1001,
      version: 7,
      lat: 52.52,
      lon: 13.405,
      tags: {
        man_made: 'surveillance',
        'camera:type': 'fixed',
        'camera:direction': 'NNE',
        operator: 'Transit Authority',
        custom_tag: 'keep-me',
      },
    });
    expect(nodes[1]).toEqual({
      id: 1002,
      version: 1,
      lat: 52.521,
      lon: 13.406,
      tags: {
        man_made: 'surveillance',
      },
    });
  });

  it('returns an empty array for invalid payloads', () => {
    expect(parseOverpassResponse(null)).toEqual([]);
    expect(parseOverpassResponse('invalid')).toEqual([]);
    expect(parseOverpassResponse({})).toEqual([]);
    expect(parseOverpassResponse({ elements: 'not-an-array' })).toEqual([]);
  });
});

describe('bbox cache', () => {
  beforeEach(() => {
    clearOverpassCache();
  });

  it('matches contained bboxes until TTL expires and clears cleanly', () => {
    const start = 1_000_000;
    recordCachedBbox(BBOX, start);

    expect(isBboxCached(BBOX, start)).toBe(true);
    expect(isBboxCached(SUB_BBOX, start + CACHE_TTL_MS - 1)).toBe(true);
    expect(isBboxCached({ ...BBOX, north: 52.55 }, start)).toBe(false);

    expect(isBboxCached(SUB_BBOX, start + CACHE_TTL_MS)).toBe(false);

    recordCachedBbox(BBOX, start);
    expect(isBboxCached(BBOX, start)).toBe(true);
    clearOverpassCache();
    expect(isBboxCached(BBOX, start)).toBe(false);
  });
});

describe('fetchCamerasInBbox', () => {
  beforeEach(() => {
    clearOverpassCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('fetches, parses, caches, and skips fetch on subsequent cache hit', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse(SAMPLE_RESPONSE));

    const first = await fetchCamerasInBbox(BBOX);
    expect(first.fromCache).toBe(false);
    expect(first.nodes).toHaveLength(2);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(typeof url).toBe('string');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    });
    expect(init?.body).toBe(`data=${encodeURIComponent(buildOverpassQuery(BBOX))}`);

    const second = await fetchCamerasInBbox(SUB_BBOX);
    expect(second).toEqual({ nodes: [], fromCache: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fetchSpy.mockResolvedValueOnce(jsonResponse(SAMPLE_RESPONSE));
    const forced = await fetchCamerasInBbox(SUB_BBOX, { force: true });
    expect(forced.fromCache).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('retries 429 and 504 with exponential backoff and respects Retry-After', async () => {
    vi.useFakeTimers();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(errorResponse(429, { 'Retry-After': '2' }))
      .mockResolvedValueOnce(errorResponse(504))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_RESPONSE));

    const onRetry = vi.fn();
    const promise = fetchCamerasInBbox(BBOX, {
      baseDelayMs: 500,
      maxRetries: 3,
      onRetry,
    });

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(1000);

    const result = await promise;
    expect(result.fromCache).toBe(false);
    expect(result.nodes).toHaveLength(2);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenNthCalledWith(1, 1, 429, 2000);
    expect(onRetry).toHaveBeenNthCalledWith(2, 2, 504, 1000);
  });

  it('caps Retry-After header at 10 seconds', async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(errorResponse(429, { 'Retry-After': '60' }))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_RESPONSE));

    const onRetry = vi.fn();
    const promise = fetchCamerasInBbox(BBOX, { baseDelayMs: 100, onRetry });

    await vi.advanceTimersByTimeAsync(10_000);
    await promise;

    expect(onRetry).toHaveBeenCalledWith(1, 429, 10_000);
  });

  it('throws OverpassError after exhausting retries and does not cache failure', async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => errorResponse(503));

    const promise = fetchCamerasInBbox(BBOX, { baseDelayMs: 100, maxRetries: 2 });
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'OverpassError',
      status: 503,
    });

    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(200);
    await assertion;

    expect(isBboxCached(BBOX)).toBe(false);
  });

  it('throws OverpassError immediately on non-retriable HTTP errors', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorResponse(400));

    await expect(fetchCamerasInBbox(BBOX)).rejects.toBeInstanceOf(OverpassError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(isBboxCached(BBOX)).toBe(false);
  });

  it('aborts cleanly during retry sleep', async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorResponse(429));
    const controller = new AbortController();

    const promise = fetchCamerasInBbox(BBOX, {
      signal: controller.signal,
      baseDelayMs: 5000,
    });
    const assertion = expect(promise).rejects.toMatchObject({ name: 'AbortError' });

    await Promise.resolve();
    controller.abort();
    await assertion;
  });
});
