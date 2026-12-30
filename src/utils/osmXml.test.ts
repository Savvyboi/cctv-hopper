import { describe, expect, it } from 'vitest';
import type { SurveillanceNode } from '../types/surveillance';
import {
  buildChangesetXml,
  buildNodeCreateXml,
  buildNodeUpdateXml,
  DEFAULT_CREATED_BY,
  escapeXml,
} from './osmXml';

describe('escapeXml', () => {
  it('escapes all five XML special characters', () => {
    expect(escapeXml(`a & b < c > d "e" 'f'`)).toBe(
      'a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;',
    );
  });

  it('leaves plain strings unchanged', () => {
    expect(escapeXml('CCTV Hopper 1.0')).toBe('CCTV Hopper 1.0');
  });
});

describe('buildChangesetXml', () => {
  it('uses DEFAULT_CREATED_BY when createdBy is omitted', () => {
    const xml = buildChangesetXml('Add camera & verify "signage"');
    expect(xml).toBe(
      `<osm><changeset><tag k="created_by" v="${DEFAULT_CREATED_BY}"/><tag k="comment" v="Add camera &amp; verify &quot;signage&quot;"/></changeset></osm>`,
    );
  });

  it('supports a custom created_by and escapes it', () => {
    const xml = buildChangesetXml("Survey <north>'s pole", 'Custom <App> & Co');
    expect(xml).toBe(
      '<osm><changeset><tag k="created_by" v="Custom &lt;App&gt; &amp; Co"/><tag k="comment" v="Survey &lt;north&gt;&apos;s pole"/></changeset></osm>',
    );
  });
});

describe('buildNodeCreateXml', () => {
  it('emits coordinates, always includes man_made=surveillance, skips blank/undefined tags, and escapes keys/values', () => {
    const xml = buildNodeCreateXml('42', 52.520008, 13.404954, {
      'man_made': 'bench',
      'camera:type': ' fixed ',
      'operator': 'City & Transit "North"',
      'note': '   ',
      'camera:direction': undefined,
      'custom<k>': "val'1",
      'empty': '',
    });

    expect(xml).toBe(
      '<osm><node changeset="42" lat="52.520008" lon="13.404954">' +
        '<tag k="man_made" v="surveillance"/>' +
        '<tag k="camera:type" v="fixed"/>' +
        '<tag k="operator" v="City &amp; Transit &quot;North&quot;"/>' +
        '<tag k="custom&lt;k&gt;" v="val&apos;1"/>' +
        '</node></osm>',
    );
  });

  it('throws RangeError for invalid coordinates or empty changeset ID', () => {
    expect(() => buildNodeCreateXml('1', 91, 0, {})).toThrow(RangeError);
    expect(() => buildNodeCreateXml('1', -90.1, 0, {})).toThrow(RangeError);
    expect(() => buildNodeCreateXml('1', 0, 181, {})).toThrow(RangeError);
    expect(() => buildNodeCreateXml('1', Number.NaN, 0, {})).toThrow(RangeError);
    expect(() => buildNodeCreateXml('   ', 0, 0, {})).toThrow(RangeError);
  });
});

describe('buildNodeUpdateXml', () => {
  it('preserves id, version, changeset, untouched arbitrary tags, skips cleared tags, and enforces man_made=surveillance', () => {
    const node: SurveillanceNode = {
      id: 987654321,
      version: 4,
      lat: 48.8566,
      lon: 2.3522,
      tags: {
        'man_made': 'surveillance',
        'source': 'survey',
        'ref': 'CAM-42',
        'operator': 'Metro <East>',
        'note': '',
        'camera:angle': '   ',
        'check_date': '2026-12-30',
        'unused': undefined,
      },
    };

    const xml = buildNodeUpdateXml('1001', node);

    expect(xml).toBe(
      '<osm><node id="987654321" version="4" changeset="1001" lat="48.8566" lon="2.3522">' +
        '<tag k="man_made" v="surveillance"/>' +
        '<tag k="source" v="survey"/>' +
        '<tag k="ref" v="CAM-42"/>' +
        '<tag k="operator" v="Metro &lt;East&gt;"/>' +
        '<tag k="check_date" v="2026-12-30"/>' +
        '</node></osm>',
    );
  });

  it('rejects non-finite coordinates on update', () => {
    const invalidNode: SurveillanceNode = {
      id: 1,
      version: 1,
      lat: 0,
      lon: Number.POSITIVE_INFINITY,
      tags: { man_made: 'surveillance' },
    };

    expect(() => buildNodeUpdateXml('9', invalidNode)).toThrow(RangeError);
  });
});
