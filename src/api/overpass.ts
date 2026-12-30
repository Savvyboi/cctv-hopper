import type { BoundingBox, SurveillanceNode } from '../types/surveillance';

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const CACHE_TTL_MS = 5 * 60 * 1000;

const RETRIABLE_STATUSES = new Set([429, 503, 504]);
const MAX_RETRY_AFTER_MS = 10_000;
const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_MAX_RETRIES = 3;

interface BboxCacheEntry {
  bbox: BoundingBox;
  expiresAt: number;
}

const bboxCache: BboxCacheEntry[] = [];

export class OverpassError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'OverpassError';
    this.status = status;
  }
}

export function getOverpassUrl(): string {
  return import.meta.env.VITE_OVERPASS_URL?.trim() || DEFAULT_OVERPASS_URL;
}

export function buildOverpassQuery(bbox: BoundingBox): string {
  return [
    '[out:json][timeout:25];',
    `node["man_made"="surveillance"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});`,
    'out meta;',
  ].join('\n');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseOverpassResponse(json: unknown): SurveillanceNode[] {
  if (!isRecord(json) || !Array.isArray(json['elements'])) {
    return [];
  }

  const nodes: SurveillanceNode[] = [];

  for (const element of json['elements']) {
    if (!isRecord(element)) {
      continue;
    }

    if (element['type'] !== 'node') {
      continue;
    }

    const id = element['id'];
    const lat = element['lat'];
    const lon = element['lon'];
    const rawTags = element['tags'];

    if (
      typeof id !== 'number' ||
      !Number.isFinite(id) ||
      typeof lat !== 'number' ||
      !Number.isFinite(lat) ||
      typeof lon !== 'number' ||
      !Number.isFinite(lon) ||
      !isRecord(rawTags) ||
      rawTags['man_made'] !== 'surveillance'
    ) {
      continue;
    }

    const rawVersion = element['version'];
    const version =
      typeof rawVersion === 'number' && Number.isFinite(rawVersion) ? rawVersion : 1;

    const extraTags: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(rawTags)) {
      if (typeof value === 'string') {
        extraTags[key] = value;
      }
    }

    const tags: SurveillanceNode['tags'] = {
      ...extraTags,
      man_made: 'surveillance',
    };

    nodes.push({
      id,
      version,
      lat,
      lon,
      tags,
    });
  }

  return nodes;
}

function pruneExpiredCache(now: number): void {
  for (let i = bboxCache.length - 1; i >= 0; i -= 1) {
    if (bboxCache[i].expiresAt <= now) {
      bboxCache.splice(i, 1);
    }
  }
}

export function isBboxCached(bbox: BoundingBox, now = Date.now()): boolean {
  pruneExpiredCache(now);

  return bboxCache.some(
    (entry) =>
      entry.bbox.south <= bbox.south &&
      entry.bbox.north >= bbox.north &&
      entry.bbox.west <= bbox.west &&
      entry.bbox.east >= bbox.east,
  );
}

export function recordCachedBbox(bbox: BoundingBox, now = Date.now()): void {
  pruneExpiredCache(now);
  bboxCache.push({
    bbox: {
      south: bbox.south,
      west: bbox.west,
      north: bbox.north,
      east: bbox.east,
    },
    expiresAt: now + CACHE_TTL_MS,
  });
}

export function clearOverpassCache(): void {
  bboxCache.length = 0;
}

export interface FetchCamerasOptions {
  signal?: AbortSignal;
  force?: boolean;
  onRetry?: (attempt: number, status: number, delayMs: number) => void;
  baseDelayMs?: number;
  maxRetries?: number;
}

function createAbortError(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (headerValue === null) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return null;
  }

  const seconds = Number.parseFloat(trimmed);
  if (!Number.isFinite(seconds) || seconds < 0) {
    return null;
  }

  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}

function sleep(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(createAbortError());
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchCamerasInBbox(
  bbox: BoundingBox,
  options?: FetchCamerasOptions,
): Promise<{ nodes: SurveillanceNode[]; fromCache: boolean }> {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw createAbortError();
  }

  if (!options?.force && isBboxCached(bbox)) {
    return { nodes: [], fromCache: true };
  }

  const url = getOverpassUrl();
  const body = `data=${encodeURIComponent(buildOverpassQuery(bbox))}`;
  const baseDelayMs = options?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body,
      signal,
    });

    if (response.ok) {
      const json: unknown = await response.json();
      const nodes = parseOverpassResponse(json);
      recordCachedBbox(bbox);
      return { nodes, fromCache: false };
    }

    if (RETRIABLE_STATUSES.has(response.status) && attempt < maxRetries) {
      const retryAttempt = attempt + 1;
      const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
      const backoffMs = baseDelayMs * 2 ** (retryAttempt - 1);
      const delayMs = retryAfterMs ?? backoffMs;

      options?.onRetry?.(retryAttempt, response.status, delayMs);
      await sleep(delayMs, signal);
      continue;
    }

    const message =
      RETRIABLE_STATUSES.has(response.status) && maxRetries > 0
        ? `Overpass API failed with HTTP ${response.status} after ${maxRetries} retries`
        : `Overpass API failed with HTTP ${response.status}`;
    throw new OverpassError(message, response.status);
  }

  throw new OverpassError('Overpass API request failed unexpectedly');
}
