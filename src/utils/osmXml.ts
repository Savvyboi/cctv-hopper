import type { SurveillanceNode } from '../types/surveillance';

export const DEFAULT_CREATED_BY = 'CCTV Hopper';

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validateCoordinates(lat: number, lon: number): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RangeError(`Invalid latitude: ${String(lat)}. Expected a finite number in [-90, 90].`);
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new RangeError(`Invalid longitude: ${String(lon)}. Expected a finite number in [-180, 180].`);
  }
}

function validateChangesetId(changesetId: string): string {
  const trimmed = changesetId.trim();
  if (trimmed.length === 0) {
    throw new RangeError('Changeset ID must be a non-empty string.');
  }
  return trimmed;
}

function buildTagElements(tags: Record<string, string | undefined>): string {
  const merged: Record<string, string | undefined> = {
    ...tags,
    man_made: 'surveillance',
  };

  const parts: string[] = [];
  for (const [key, rawValue] of Object.entries(merged)) {
    if (key.trim().length === 0 || typeof rawValue !== 'string') {
      continue;
    }
    const trimmed = rawValue.trim();
    if (trimmed.length === 0) {
      continue;
    }
    parts.push(`<tag k="${escapeXml(key)}" v="${escapeXml(trimmed)}"/>`);
  }

  return parts.join('');
}

export function buildChangesetXml(comment: string, createdBy = DEFAULT_CREATED_BY): string {
  return (
    '<osm><changeset>' +
    `<tag k="created_by" v="${escapeXml(createdBy)}"/>` +
    `<tag k="comment" v="${escapeXml(comment)}"/>` +
    '</changeset></osm>'
  );
}

export function buildNodeCreateXml(
  changesetId: string,
  lat: number,
  lon: number,
  tags: Record<string, string | undefined>,
): string {
  const validChangesetId = validateChangesetId(changesetId);
  validateCoordinates(lat, lon);

  return (
    `<osm><node changeset="${escapeXml(validChangesetId)}" lat="${lat}" lon="${lon}">` +
    buildTagElements(tags) +
    '</node></osm>'
  );
}

export function buildNodeUpdateXml(changesetId: string, node: SurveillanceNode): string {
  const validChangesetId = validateChangesetId(changesetId);
  validateCoordinates(node.lat, node.lon);

  return (
    `<osm><node id="${node.id}" version="${node.version}" changeset="${escapeXml(validChangesetId)}" lat="${node.lat}" lon="${node.lon}">` +
    buildTagElements(node.tags) +
    '</node></osm>'
  );
}
