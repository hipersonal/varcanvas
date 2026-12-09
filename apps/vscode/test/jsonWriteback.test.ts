// SPIKE01 — DTCG JSON write-back engine tests
import { describe, it, expect } from 'vitest';
import {
  renameGroup,
  rewriteRefs,
  reorderGroup,
  groupOrder,
  insertIntoGroup,
  removeFromGroup,
  scaffoldDtcg,
  serializeDtcg,
  type JsonGroup,
} from '../src/lib/jsonWriteback';

const doc = (): JsonGroup => ({
  $schema: 'https://design-tokens.github.io/community-group/format/',
  'shade-neutral': {
    '50':  { $type: 'color', $value: '#f0f0f0' },
    '100': { $type: 'color', $value: '#e5e6e6' },
  },
  spacing: {
    '2': { $type: 'dimension', $value: '2px' },
    '3': { $type: 'dimension', $value: '3px' },
    '5': { $type: 'dimension', $value: '5px' },
  },
  surface: {
    app: { $type: 'color', $value: '{shade-neutral.50}' },
  },
});

describe('renameGroup', () => {
  it('renames a group in place (key order preserved) and rewrites refs', () => {
    const out = renameGroup(doc(), ['shade-neutral'], 'shade-gray');
    expect(Object.keys(out)).toEqual(['$schema', 'shade-gray', 'spacing', 'surface']);
    const surface = out.surface as JsonGroup;
    expect((surface.app as JsonGroup).$value).toBe('{shade-gray.50}');
  });

  it('renames nested groups', () => {
    const d: JsonGroup = { a: { b: { t: { $value: '1' } } }, c: { $value: '{a.b.t}' } };
    const out = renameGroup(d, ['a', 'b'], 'z');
    expect(Object.keys(out.a as JsonGroup)).toEqual(['z']);
    expect((out.c as JsonGroup).$value).toBe('{a.z.t}');
  });
});

describe('rewriteRefs', () => {
  it('only rewrites exact path-prefix matches', () => {
    const d: JsonGroup = {
      x: { $value: '{spacing.2}' },
      y: { $value: '{spacing2.4}' },
    };
    const out = rewriteRefs(d, 'spacing', 'gap');
    expect((out.x as JsonGroup).$value).toBe('{gap.2}');
    expect((out.y as JsonGroup).$value).toBe('{spacing2.4}');
  });
});

describe('reorderGroup', () => {
  it('SPIKE FINDING: integer-like keys cannot be key-order-permuted — falls back to $extensions order', () => {
    // JS iterates {"5":…,"2":…} as 2,5 no matter the insertion order, so the
    // explicit order must be persisted in $extensions instead.
    const out = reorderGroup(doc(), ['spacing'], ['5', '2', '3']);
    const spacing = out.spacing as JsonGroup;
    const ext = (spacing.$extensions as JsonGroup)['net.lonko.varcanvas'] as JsonGroup;
    expect(ext.order).toEqual(['5', '2', '3']);
    expect(groupOrder(spacing)).toEqual(['5', '2', '3']);
  });

  it('reads a legacy net.lonko.tokenflow order and migrates it to the current namespace on write', () => {
    const legacyDoc = doc();
    (legacyDoc.spacing as JsonGroup).$extensions = { 'net.lonko.tokenflow': { order: ['5', '2', '3'] } };

    // Read side: groupOrder honours the legacy-tagged order.
    expect(groupOrder(legacyDoc.spacing as JsonGroup)).toEqual(['5', '2', '3']);

    // Write side: reordering migrates the group to the current namespace only.
    const out = reorderGroup(legacyDoc, ['spacing'], ['3', '2', '5']);
    const spacing = out.spacing as JsonGroup;
    const ext = spacing.$extensions as JsonGroup;
    expect(ext['net.lonko.varcanvas']).toEqual({ order: ['3', '2', '5'] });
    expect(ext['net.lonko.tokenflow']).toBeUndefined();
  });

  it('reorders non-numeric top-level groups via real key order', () => {
    const out = reorderGroup(doc(), [], ['spacing', 'shade-neutral']);
    expect(Object.keys(out)).toEqual(['$schema', 'spacing', 'shade-neutral', 'surface']);
    expect(out.$extensions).toBeUndefined();  // representable — no sidecar order
  });

  it('round-trips: restoring natural order drops the $extensions order', () => {
    const shuffled = reorderGroup(doc(), ['spacing'], ['5', '3', '2']);
    const restored = reorderGroup(shuffled, ['spacing'], ['2', '3', '5']);
    expect(serializeDtcg(restored)).toBe(serializeDtcg(doc()));
  });

  it('groupOrder reconciles stale entries and appends unknown keys (legacy namespace)', () => {
    // Both fixtures use the legacy net.lonko.tokenflow key to prove the read
    // fallback still works, not just the current net.lonko.varcanvas one.
    const g: JsonGroup = {
      a: { $value: '1' },
      b: { $value: '2' },
      $extensions: { 'net.lonko.tokenflow': { order: ['b', 'ghost', 'a'] } },
    };
    expect(groupOrder(g)).toEqual(['b', 'a']);
    const g2: JsonGroup = {
      a: { $value: '1' }, b: { $value: '2' },
      $extensions: { 'net.lonko.tokenflow': { order: ['b'] } },
    };
    expect(groupOrder(g2)).toEqual(['b', 'a']);
  });

  it('groupOrder prefers the current namespace when both are present', () => {
    const g: JsonGroup = {
      a: { $value: '1' }, b: { $value: '2' },
      $extensions: {
        'net.lonko.varcanvas':  { order: ['b', 'a'] },
        'net.lonko.tokenflow':  { order: ['a', 'b'] },
      },
    };
    expect(groupOrder(g)).toEqual(['b', 'a']);
  });
});

describe('insertIntoGroup / removeFromGroup', () => {
  it('inserts after an anchor', () => {
    const out = insertIntoGroup(doc(), ['spacing'], '4', { $type: 'dimension', $value: '4px' }, '3');
    expect(Object.keys(out.spacing as JsonGroup)).toEqual(['2', '3', '4', '5']);
  });

  it('appends without anchor', () => {
    const out = insertIntoGroup(doc(), ['spacing'], '8', { $type: 'dimension', $value: '8px' });
    expect(Object.keys(out.spacing as JsonGroup)).toEqual(['2', '3', '5', '8']);
  });

  it('removes a key', () => {
    const out = removeFromGroup(doc(), ['spacing'], '3');
    expect(Object.keys(out.spacing as JsonGroup)).toEqual(['2', '5']);
  });
});

describe('scaffoldDtcg', () => {
  it('builds a document from seed tokens', () => {
    const out = scaffoldDtcg([
      { path: ['seed', 'primary'], type: 'color', value: '#1683ff' },
      { path: ['spacing', '8'], type: 'dimension', value: '8px' },
    ]);
    expect((out.$schema as string)).toContain('design-tokens');
    expect(((out.seed as JsonGroup).primary as JsonGroup).$value).toBe('#1683ff');
    expect(((out.spacing as JsonGroup)['8'] as JsonGroup).$value).toBe('8px');
  });
});
