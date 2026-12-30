import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurveillanceNode } from '../types/surveillance';
import { authenticatedRequest } from './auth';
import {
  createSurveillanceNode,
  formatUtcIsoDate,
  updateSurveillanceNode,
  verifySurveillanceNode,
} from './osmWrite';

vi.mock('./auth', () => ({
  authenticatedRequest: vi.fn(),
}));

const mockedRequest = vi.mocked(authenticatedRequest);

const EXISTING_NODE: SurveillanceNode = {
  id: 555111,
  version: 3,
  lat: 52.52,
  lon: 13.405,
  tags: {
    man_made: 'surveillance',
    source: 'local_knowledge',
    ref: 'BER-09',
    operator: 'Transit Co',
    note: 'Old note',
    'camera:type': 'fixed',
  },
};

describe('formatUtcIsoDate', () => {
  it('formats a Date as YYYY-MM-DD in UTC', () => {
    expect(formatUtcIsoDate(new Date('2026-01-05T23:59:59.000Z'))).toBe('2026-01-05');
    expect(formatUtcIsoDate(new Date('2026-12-31T00:00:00.000Z'))).toBe('2026-12-31');
  });
});

describe('createSurveillanceNode', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    vi.restoreAllMocks();
  });

  it('opens a changeset, creates the node, closes the changeset, and returns version 1 with cleaned tags', async () => {
    mockedRequest
      .mockResolvedValueOnce('777\n')
      .mockResolvedValueOnce('123456\n')
      .mockResolvedValueOnce('');

    const created = await createSurveillanceNode(
      52.52,
      13.405,
      {
        'camera:type': ' dome ',
        'operator': '  ',
        'note': undefined,
        'man_made': 'lamp',
      },
      'Survey camera',
    );

    expect(mockedRequest).toHaveBeenCalledTimes(3);
    expect(mockedRequest.mock.calls[0][0]).toBe('PUT');
    expect(mockedRequest.mock.calls[0][1]).toBe('/api/0.6/changeset/create');
    expect(mockedRequest.mock.calls[0][2]).toContain('<tag k="comment" v="Survey camera"/>');

    expect(mockedRequest.mock.calls[1][0]).toBe('PUT');
    expect(mockedRequest.mock.calls[1][1]).toBe('/api/0.6/node/create');
    expect(mockedRequest.mock.calls[1][2]).toContain('changeset="777"');
    expect(mockedRequest.mock.calls[1][2]).toContain('<tag k="man_made" v="surveillance"/>');
    expect(mockedRequest.mock.calls[1][2]).toContain('<tag k="camera:type" v="dome"/>');

    expect(mockedRequest.mock.calls[2]).toEqual(['PUT', '/api/0.6/changeset/777/close']);

    expect(created).toEqual({
      id: 123456,
      version: 1,
      lat: 52.52,
      lon: 13.405,
      tags: {
        man_made: 'surveillance',
        'camera:type': 'dome',
      },
    });
  });

  it('still closes the changeset when node creation fails', async () => {
    mockedRequest
      .mockResolvedValueOnce('888')
      .mockRejectedValueOnce(new Error('HTTP 400 Bad Request'))
      .mockResolvedValueOnce('');

    await expect(createSurveillanceNode(52.52, 13.405, {})).rejects.toThrow(
      'HTTP 400 Bad Request',
    );

    expect(mockedRequest).toHaveBeenCalledTimes(3);
    expect(mockedRequest.mock.calls[2]).toEqual(['PUT', '/api/0.6/changeset/888/close']);
  });
});

describe('updateSurveillanceNode', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    vi.restoreAllMocks();
  });

  it('preserves untouched arbitrary tags, deletes blanked keys, and updates version', async () => {
    mockedRequest
      .mockResolvedValueOnce('901')
      .mockResolvedValueOnce('4')
      .mockResolvedValueOnce('');

    const updated = await updateSurveillanceNode(EXISTING_NODE, {
      note: '   ',
      operator: 'Updated Operator',
      'camera:type': undefined,
      'surveillance:signage': 'yes',
    });

    expect(mockedRequest).toHaveBeenCalledTimes(3);
    expect(mockedRequest.mock.calls[1][0]).toBe('PUT');
    expect(mockedRequest.mock.calls[1][1]).toBe('/api/0.6/node/555111');
    const body = mockedRequest.mock.calls[1][2] ?? '';
    expect(body).toContain('id="555111" version="3" changeset="901"');
    expect(body).toContain('<tag k="source" v="local_knowledge"/>');
    expect(body).toContain('<tag k="ref" v="BER-09"/>');
    expect(body).toContain('<tag k="operator" v="Updated Operator"/>');
    expect(body).toContain('<tag k="surveillance:signage" v="yes"/>');
    expect(body).not.toContain('k="note"');
    expect(body).not.toContain('k="camera:type"');

    expect(mockedRequest.mock.calls[2]).toEqual(['PUT', '/api/0.6/changeset/901/close']);

    expect(updated).toEqual({
      id: 555111,
      version: 4,
      lat: 52.52,
      lon: 13.405,
      tags: {
        man_made: 'surveillance',
        source: 'local_knowledge',
        ref: 'BER-09',
        operator: 'Updated Operator',
        'surveillance:signage': 'yes',
      },
    });
  });

  it('still closes the changeset when node update fails (e.g. 409 conflict)', async () => {
    mockedRequest
      .mockResolvedValueOnce('902')
      .mockRejectedValueOnce(new Error('HTTP 409 Conflict'))
      .mockResolvedValueOnce('');

    await expect(
      updateSurveillanceNode(EXISTING_NODE, { operator: 'New Op' }),
    ).rejects.toThrow('HTTP 409 Conflict');

    expect(mockedRequest).toHaveBeenCalledTimes(3);
    expect(mockedRequest.mock.calls[2]).toEqual(['PUT', '/api/0.6/changeset/902/close']);
  });
});

describe('verifySurveillanceNode', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
  });

  it('sets check_date to UTC YYYY-MM-DD and preserves all other tags', async () => {
    mockedRequest
      .mockResolvedValueOnce('950')
      .mockResolvedValueOnce('4')
      .mockResolvedValueOnce('');

    const verified = await verifySurveillanceNode(
      EXISTING_NODE,
      new Date('2026-12-30T22:15:00.000Z'),
    );

    expect(mockedRequest.mock.calls[0][2]).toContain(
      'Verified surveillance camera presence (CCTV Hopper)',
    );
    expect(verified).toEqual({
      ...EXISTING_NODE,
      version: 4,
      tags: {
        ...EXISTING_NODE.tags,
        check_date: '2026-12-30',
      },
    });
  });
});
