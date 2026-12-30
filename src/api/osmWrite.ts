import type { SurveillanceNode } from '../types/surveillance';
import {
  buildChangesetXml,
  buildNodeCreateXml,
  buildNodeUpdateXml,
} from '../utils/osmXml';
import { authenticatedRequest } from './auth';

function cleanTags(tags: Record<string, string | undefined>): SurveillanceNode['tags'] {
  const cleaned: Record<string, string | undefined> = {};

  for (const [key, rawValue] of Object.entries(tags)) {
    if (key.trim().length === 0 || typeof rawValue !== 'string') {
      continue;
    }
    const trimmed = rawValue.trim();
    if (trimmed.length === 0) {
      continue;
    }
    cleaned[key] = trimmed;
  }

  return {
    ...cleaned,
    man_made: 'surveillance',
  };
}

function parsePositiveIntegerResponse(raw: string, label: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Unexpected OSM API response for ${label}: "${trimmed}"`);
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid numeric ${label} returned by OSM API: "${trimmed}"`);
  }
  return value;
}

async function openChangeset(comment: string): Promise<string> {
  const response = await authenticatedRequest(
    'PUT',
    '/api/0.6/changeset/create',
    buildChangesetXml(comment),
  );
  const id = response.trim();
  if (!/^\d+$/.test(id)) {
    throw new Error(`Unexpected changeset ID returned by OSM API: "${id}"`);
  }
  return id;
}

async function closeChangeset(changesetId: string): Promise<void> {
  try {
    await authenticatedRequest('PUT', `/api/0.6/changeset/${changesetId}/close`);
  } catch (error) {
    console.warn(`Failed to close OSM changeset ${changesetId}:`, error);
  }
}

export function formatUtcIsoDate(date = new Date()): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function createSurveillanceNode(
  lat: number,
  lon: number,
  tags: Record<string, string | undefined>,
  comment = 'Add surveillance camera (CCTV Hopper)',
): Promise<SurveillanceNode> {
  const cleanedTags = cleanTags(tags);
  const changesetId = await openChangeset(comment);

  try {
    const response = await authenticatedRequest(
      'PUT',
      '/api/0.6/node/create',
      buildNodeCreateXml(changesetId, lat, lon, cleanedTags),
    );
    const id = parsePositiveIntegerResponse(response, 'node ID');

    return {
      id,
      version: 1,
      lat,
      lon,
      tags: cleanedTags,
    };
  } finally {
    await closeChangeset(changesetId);
  }
}

export async function updateSurveillanceNode(
  node: SurveillanceNode,
  tagPatch: Record<string, string | undefined>,
  comment = 'Update surveillance camera tags (CCTV Hopper)',
): Promise<SurveillanceNode> {
  const mergedTags: Record<string, string | undefined> = { ...node.tags };

  for (const [key, rawValue] of Object.entries(tagPatch)) {
    if (rawValue === undefined || rawValue.trim().length === 0) {
      delete mergedTags[key];
    } else {
      mergedTags[key] = rawValue.trim();
    }
  }

  const nextTags: SurveillanceNode['tags'] = {
    ...mergedTags,
    man_made: 'surveillance',
  };

  const nextNode: SurveillanceNode = {
    ...node,
    tags: nextTags,
  };

  const changesetId = await openChangeset(comment);

  try {
    const response = await authenticatedRequest(
      'PUT',
      `/api/0.6/node/${node.id}`,
      buildNodeUpdateXml(changesetId, nextNode),
    );
    const version = parsePositiveIntegerResponse(response, 'node version');

    return {
      ...nextNode,
      version,
    };
  } finally {
    await closeChangeset(changesetId);
  }
}

export async function verifySurveillanceNode(
  node: SurveillanceNode,
  today?: Date,
): Promise<SurveillanceNode> {
  return updateSurveillanceNode(
    node,
    { check_date: formatUtcIsoDate(today) },
    'Verified surveillance camera presence (CCTV Hopper)',
  );
}
