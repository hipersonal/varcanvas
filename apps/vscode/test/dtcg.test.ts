import { describe, it, expect, beforeAll } from 'vitest';
import {
  toDtcg,
  indexTokenPositions,
  buildPositionIndex,
  positionKey,
  hexToComponents,
  componentsToHex,
  type DtcgColorValue,
  type DtcgDimensionValue,
} from '../src/dtcg';
import type { TokenEntry } from '../src/tokenParser';
import { initColor } from '../src/color';

// Initialise the lazy culori module before any colour conversion tests run.
beforeAll(async () => { await initColor(); });

// ── Colour helpers ─────────────────────────────────────────────────────────

describe('hexToComponents / componentsToHex', () => {
  it('round-trips a 6-digit hex', () => {
    const hex   = '#005ccc';
    const comps = hexToComponents(hex);
    expect(comps).not.toBeNull();
    expect(componentsToHex(comps!)).toBe(hex);
  });

  it('returns null for invalid hex', () => {
    expect(hexToComponents('#xyz')).toBeNull();
    expect(hexToComponents('red')).toBeNull();
  });

  it('encodes alpha in 8-digit hex', () => {
    const result = componentsToHex({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 });
    expect(result).toMatch(/^#[0-9a-f]{8}$/i);
  });
});

// ── toDtcg ────────────────────────────────────────────────────────────────

describe('toDtcg', () => {
  const primitives: TokenEntry[] = [
    { name: '--color-blue',   rawValue: '#005ccc', refs: [], file: 'tokens.css', level: 0, type: 'color'   },
    { name: '--space-4',      rawValue: '4px',     refs: [], file: 'tokens.css', level: 0, type: 'spacing' },
    { name: '--font-body',    rawValue: 'Inter',   refs: [], file: 'tokens.css', level: 0, type: 'text'    },
    { name: '--unknown-val',  rawValue: 'auto',    refs: [], file: 'tokens.css', level: 0                  },
  ];

  it('produces a color value object for color tokens', () => {
    const doc = toDtcg(primitives);
    const colorToken = (doc['color'] as Record<string, unknown>)['blue'] as Record<string, unknown>;
    const val = colorToken['$value'] as DtcgColorValue;
    expect(val.colorSpace).toBe('srgb');
    expect(val.hex).toBe('#005ccc');
    expect(Array.isArray(val.components)).toBe(true);
    expect(val.alpha).toBe(1);
  });

  it('produces a dimension value object for spacing tokens', () => {
    const doc = toDtcg(primitives);
    const dimToken = (doc['space'] as Record<string, unknown>)['4'] as Record<string, unknown>;
    const val = dimToken['$value'] as DtcgDimensionValue;
    expect(val.value).toBe(4);
    expect(val.unit).toBe('px');
  });

  it('sets $type for color tokens', () => {
    const doc = toDtcg(primitives);
    const colorToken = (doc['color'] as Record<string, unknown>)['blue'] as Record<string, unknown>;
    expect(colorToken['$type']).toBe('color');
  });

  it('sets $type = dimension for spacing tokens', () => {
    const doc = toDtcg(primitives);
    const dimToken = (doc['space'] as Record<string, unknown>)['4'] as Record<string, unknown>;
    expect(dimToken['$type']).toBe('dimension');
  });

  it('omits $type for text tokens', () => {
    const doc = toDtcg(primitives);
    const textToken = (doc['font'] as Record<string, unknown>)['body'] as Record<string, unknown>;
    expect(textToken['$type']).toBeUndefined();
  });

  it('omits $type for unknown-type tokens', () => {
    const doc = toDtcg(primitives);
    const unk = (doc['unknown'] as Record<string, unknown>)['val'] as Record<string, unknown>;
    expect(unk['$type']).toBeUndefined();
  });

  it('stores cssName in extensions', () => {
    const doc = toDtcg(primitives);
    const colorToken = (doc['color'] as Record<string, unknown>)['blue'] as Record<string, unknown>;
    const ext = colorToken['$extensions'] as Record<string, unknown>;
    const lonko = ext['net.lonko.varcanvas'] as Record<string, unknown>;
    expect(lonko['cssName']).toBe('--color-blue');
  });

  it('writes a reference value for single-ref tokens', () => {
    const tokens: TokenEntry[] = [
      { name: '--color-blue',   rawValue: '#005ccc',              refs: [],              file: 'tokens.css', level: 0, type: 'color' },
      { name: '--brand-primary',rawValue: 'var(--color-blue)',    refs: ['--color-blue'], file: 'tokens.css', level: 1, type: 'color' },
    ];
    const doc  = toDtcg(tokens);
    const ref  = (doc['brand'] as Record<string, unknown>)['primary'] as Record<string, unknown>;
    expect(ref['$value']).toBe('{color.blue}');
  });
});

// ── Source position index ────────────────────────────────────────────────
//
// fromDtcg used to be a loader. Reading tokens out of DTCG now goes through
// Style Dictionary (src/lib/sdReader.ts), because a CSS name cannot be split
// back into a path. What this module still owns is *where* each token sits —
// Style Dictionary reports a file but no offsets.

const SAMPLE = `{
  "$schema": "https://design-tokens.github.io/community-group/format/",
  "font": {
    "h1": {
      "family":      { "$type": "string", "$value": "Inter, sans-serif" },
      "line-height": { "$type": "dimension", "$value": "43px" }
    }
  },
  "surface": {
    "app": { "$type": "color", "$value": "{shade-neutral.25}" }
  }
}
`;

describe('indexTokenPositions', () => {
  const index = indexTokenPositions(SAMPLE, 'tokens/sample.json');

  it('indexes every leaf token by its dotted path', () => {
    expect([...index.keys()].sort()).toEqual([
      'font.h1.family',
      'font.h1.line-height',
      'surface.app',
    ]);
  });

  it('keeps a hyphenated leaf segment as one path segment', () => {
    expect(index.get('font.h1.line-height')!.path).toEqual(['font', 'h1', 'line-height']);
  });

  it('reports the 0-based line and column of the token key', () => {
    const pos = index.get('font.h1.line-height')!;
    expect(pos.line).toBe(5);
    expect(SAMPLE.split('\n')[pos.line].slice(pos.column)).toMatch(/^"line-height"/);
  });

  it('reports a byte range covering the whole property', () => {
    const pos = index.get('surface.app')!;
    expect(SAMPLE.slice(pos.offset, pos.offset + pos.length))
      .toBe('"app": { "$type": "color", "$value": "{shade-neutral.25}" }');
  });

  it('reports a byte range covering just the $value, for a minimal edit', () => {
    const pos = index.get('surface.app')!;
    expect(SAMPLE.slice(pos.valueOffset!, pos.valueOffset! + pos.valueLength!))
      .toBe('"{shade-neutral.25}"');
  });

  it('records the file it was given', () => {
    expect(index.get('surface.app')!.file).toBe('tokens/sample.json');
  });

  it('never treats a $-prefixed key as a token or a path segment', () => {
    expect([...index.keys()].some(k => k.includes('$'))).toBe(false);
  });

  it('recognises SD-v3 legacy `value` as a token marker', () => {
    const legacy = indexTokenPositions('{ "a": { "b": { "value": "#fff", "type": "color" } } }', 'f.json');
    expect([...legacy.keys()]).toEqual(['a.b']);
  });

  it('tolerates comments and trailing commas', () => {
    const jsonc = `{
      // a themed colour
      "surface": { "app": { "$value": "#fff", }, },
    }`;
    expect([...indexTokenPositions(jsonc, 'f.json').keys()]).toEqual(['surface.app']);
  });

  it('returns an empty index for malformed input instead of throwing', () => {
    expect(() => indexTokenPositions('{{{ not json', 'f.json')).not.toThrow();
    expect(indexTokenPositions('', 'f.json').size).toBe(0);
  });
});

describe('buildPositionIndex', () => {
  const dark = `{ "surface": { "app": { "$type": "color", "$value": "{shade-neutral.900}" } } }`;

  it('keeps same-path declarations from different files apart', () => {
    const merged = buildPositionIndex([
      { file: 'tokens/light.json', text: SAMPLE },
      { file: 'tokens/dark.json',  text: dark },
    ]);
    expect(merged.get(positionKey('tokens/light.json', ['surface', 'app']))!.file)
      .toBe('tokens/light.json');
    expect(merged.get(positionKey('tokens/dark.json', ['surface', 'app']))!.file)
      .toBe('tokens/dark.json');
  });

  it('joins onto the reader output by file and path', () => {
    const merged = buildPositionIndex([{ file: 'tokens/light.json', text: SAMPLE }]);
    // Exactly the key a JsonTokenEntry can build from jsonFile + jsonPath.
    expect(merged.has(positionKey('tokens/light.json', ['font', 'h1', 'line-height']))).toBe(true);
  });
});

// ── $extensions metadata block (TOK-10) ──────────────────────────────────

import { readDtcgMeta, extractOtherExtensions, type TflowCollection } from '../src/dtcg';

describe('$extensions metadata (TOK-10)', () => {
  const tokens: TokenEntry[] = [
    { name: '--color-blue', rawValue: '#005ccc', refs: [], file: 'f.css', level: 0, type: 'color' },
  ];

  it('toDtcg writes schemaVersion 1 and default tiers at root $extensions', () => {
    const doc = toDtcg(tokens);
    const meta = readDtcgMeta(doc);
    expect(meta).not.toBeNull();
    expect(meta!.schemaVersion).toBe(1);
    expect(meta!.tiers['0']).toBe('Primitive');
    expect(meta!.tiers['1']).toBe('Semantic');
    expect(meta!.tiers['2']).toBe('Component');
  });

  it('toDtcg embeds provided collections and custom tiers', () => {
    const coll: TflowCollection = { id: 'col-1', members: ['--color-blue'], collapsed: false };
    const doc = toDtcg(tokens, {
      meta: { collections: [coll], tiers: { '0': 'Global', '1': 'Alias' } },
    });
    const meta = readDtcgMeta(doc);
    expect(meta!.collections).toHaveLength(1);
    expect(meta!.collections[0].id).toBe('col-1');
    expect(meta!.tiers['0']).toBe('Global');
  });

  it('third-party $extensions namespace is preserved through toDtcg', () => {
    const other = { 'com.example.plugin': { version: 2, tags: ['brand'] } };
    const doc = toDtcg(tokens, { otherExtensions: other });
    expect((doc.$extensions as Record<string, unknown>)['com.example.plugin'])
      .toEqual({ version: 2, tags: ['brand'] });
  });

  it('extractOtherExtensions strips net.lonko.varcanvas but keeps the rest', () => {
    const doc = toDtcg(tokens, {
      otherExtensions: { 'com.foo': { x: 1 } },
    });
    const others = extractOtherExtensions(doc);
    expect(others['com.foo']).toEqual({ x: 1 });
    expect(others['net.lonko.varcanvas']).toBeUndefined();
  });

  it('readDtcgMeta returns null when block is absent', () => {
    expect(readDtcgMeta({})).toBeNull();
  });

  // ── Legacy namespace fallback (pre-rename net.lonko.tokenflow) ───────────

  it('readDtcgMeta still resolves data tagged under the legacy net.lonko.tokenflow namespace', () => {
    const doc = {
      $extensions: {
        'net.lonko.tokenflow': {
          schemaVersion: 1,
          tiers: { '0': 'Primitive' },
          collections: [{ id: 'legacy-col', members: ['--color-blue'], collapsed: false }],
        },
      },
    };
    const meta = readDtcgMeta(doc);
    expect(meta).not.toBeNull();
    expect(meta!.collections[0].id).toBe('legacy-col');
    expect(meta!.tiers['0']).toBe('Primitive');
  });

  it('extractOtherExtensions strips the legacy net.lonko.tokenflow key too', () => {
    const doc = {
      $extensions: {
        'net.lonko.tokenflow': { schemaVersion: 1, tiers: {}, collections: [] },
        'com.foo': { x: 1 },
      },
    };
    const others = extractOtherExtensions(doc);
    expect(others['com.foo']).toEqual({ x: 1 });
    expect(others['net.lonko.tokenflow']).toBeUndefined();
  });

  it('toDtcg + readDtcgMeta round-trip preserves collections and tiers', () => {
    const coll: TflowCollection = { id: 'palette', members: ['--color-blue'], collapsed: true };
    const doc  = toDtcg(tokens, { meta: { collections: [coll], tiers: { '0': 'Base' } } });
    const meta = readDtcgMeta(doc);
    expect(meta!.collections[0]).toEqual(coll);
    expect(meta!.tiers['0']).toBe('Base');
  });
});
