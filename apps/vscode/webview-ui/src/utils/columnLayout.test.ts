import { describe, it, expect } from 'vitest';
import {
  layoutColumns, columnStarts, COLUMN_COLLAPSED_W, stackConverters, CONVERTER_W,
  ROW_HEIGHT, COLL_GAP, COL_WIDTH, collHeight, compositeHeight, slotHeight, deriveYPositions, findSlot,
  findDropCollectionId, followVariantCards, layoutYPositions, columnBottoms, newCardTop, seedPositions,
} from './columnLayout';
import type { CollectionEntry, TokenEntry } from '../types';
import type { ColumnRecord } from '../../../src/lib/columns';

const opts = { defaultWidth: 240, converterWidth: CONVERTER_W, gutter: 80 };
const col = (id: string, position: string, kind: ColumnRecord['kind'] = 'tier', width?: number): ColumnRecord =>
  ({ id, position, kind, ...(width ? { width } : {}) });

describe('layoutColumns', () => {
  it('is the prefix sum of width plus gutter, as it always was for tiers', () => {
    const { tierX } = layoutColumns([col('a', 'A'), col('b', 'B'), col('c', 'C')], opts);
    expect(tierX).toEqual([0, 320, 640]);
  });

  it('follows a resized column', () => {
    const { tierX } = layoutColumns([col('a', 'A', 'tier', 300), col('b', 'B'), col('c', 'C')], opts);
    expect(tierX).toEqual([0, 380, 700]);
  });

  it('sets the converter column among the tiers like any other column, and leaves it out of the tier levels', () => {
    const { boxes, tierX } = layoutColumns([col('p', 'A'), col('m', 'B', 'converters'), col('s', 'C'), col('c', 'D')], opts);
    expect(boxes.map(b => [b.id, b.x, b.width])).toEqual([['p', 0, 240], ['m', 320, 180], ['s', 580, 240], ['c', 900, 240]]);
    expect(tierX).toEqual([0, 580, 900]);
  });

  it('gives a collapsed column the strip\'s width, whatever it was resized to, and pulls the rest in behind it', () => {
    const folded = { ...col('b', 'B', 'tier', 300), collapsed: true };
    const { boxes, tierX } = layoutColumns([col('a', 'A'), folded, col('c', 'C')], opts);
    expect(boxes.map(b => [b.id, b.x, b.width, b.collapsed])).toEqual([['a', 0, 240, undefined], ['b', 320, COLUMN_COLLAPSED_W, true], ['c', 320 + COLUMN_COLLAPSED_W + 80, 240, undefined]]);
    expect(tierX).toEqual([0, 320, 440]);
  });

  it('reads the order from the positions, not from the list', () => {
    const { boxes } = layoutColumns([col('s', 'C'), col('p', 'A'), col('m', 'B', 'converters')], opts);
    expect(boxes.map(b => b.id)).toEqual(['p', 'm', 's']);
  });

  it('resizes the converter column on its own', () => {
    const { boxes } = layoutColumns([col('m', 'A', 'converters', 260), col('p', 'B')], opts);
    expect(boxes[0].width).toBe(260);
    expect(boxes[1].x).toBe(340);
  });

  it('starts at zero whichever column is first', () => {
    expect(layoutColumns([col('m', 'A', 'converters'), col('p', 'B')], opts).boxes[0].x).toBe(0);
  });
});

describe('stackConverters', () => {
  it('leaves nodes where they want to be when they do not collide', () => {
    const out = stackConverters([{ id: 'a', y: 0 }, { id: 'b', y: 200 }], 74);
    expect(out.get('a')).toBe(0);
    expect(out.get('b')).toBe(200);
  });

  it('moves a node down just far enough to clear the one above', () => {
    const out = stackConverters([{ id: 'a', y: 100 }, { id: 'b', y: 120 }, { id: 'c', y: 130 }], 74);
    expect(out.get('a')).toBe(100);
    expect(out.get('b')).toBe(174);
    expect(out.get('c')).toBe(248);
  });

  it('is the same whatever order they are given in', () => {
    const a = stackConverters([{ id: 'a', y: 0 }, { id: 'b', y: 0 }], 74);
    const b = stackConverters([{ id: 'b', y: 0 }, { id: 'a', y: 0 }], 74);
    expect([...a]).toEqual([...b]);
  });
});

// ── Vertical slots ───────────────────────────────────────────────────────────

const tok = (name: string, level = 0, over: Partial<TokenEntry> = {}): TokenEntry =>
  ({ name, rawValue: '1px', refs: [], file: 'a.css', level, ...over }) as TokenEntry;

const colour = (name: string, hex: string, level = 0) => tok(name, level, { rawValue: hex });

const coll = (id: string, tokens: TokenEntry[], over: Partial<CollectionEntry> = {}): CollectionEntry =>
  ({ id, prefix: id, label: id, tokens, type: 'color', level: 0, file: 'a.css', ...over }) as CollectionEntry;

// A three-colour ramp (draws a shade strip) and a two-step spacing set (does not).
const ramp   = coll('ramp', [colour('--r-1', '#111111'), colour('--r-2', '#222222'), colour('--r-3', '#333333')]);
const spaces = coll('space', [tok('--s-1'), tok('--s-2')], { type: 'spacing' });
const collectionMap = new Map([[ramp.id, ramp], [spaces.id, spaces]]);
const font = tok('--type-body', 0, { rawValue: 'italic 700 16px/1.5 var(--ff-body)', dtcgType: 'typography' });
const tokenMap = new Map<string, TokenEntry>([...ramp.tokens, ...spaces.tokens, tok('--a'), tok('--b'), font].map(t => [t.name, t]));
const none = new Set<string>();

describe('collHeight', () => {
  it('is the header and border when collapsed, plus 5 for a shade strip', () => {
    expect(collHeight(10, false, false, false)).toBe(56);
    expect(collHeight(10, false, true, false)).toBe(61);
  });

  it('is 57 plus a flat 22 per row when expanded, and 23 more for a scope label', () => {
    expect(collHeight(3, true, true, false)).toBe(57 + 66);
    expect(collHeight(3, true, false, true)).toBe(57 + 23 + 66);
  });
});

describe('compositeHeight', () => {
  it('is padded header height when folded or empty', () => {
    expect(compositeHeight({ parts: [1, 2, 3], expanded: false })).toBe(52);
    expect(compositeHeight({ parts: [] })).toBe(52);
  });

  it('adds 31 per parameter row when open, and 22 for a mode subtitle', () => {
    expect(compositeHeight({ parts: [1, 2] })).toBe(52 + 8 + 62);
    expect(compositeHeight({ parts: [1, 2], modeLabel: 'Light' })).toBe(52 + 8 + 22 + 62);
  });
});

describe('slotHeight', () => {
  it('gives an ordinary token one row', () => {
    expect(slotHeight('--a', collectionMap, none, tokenMap)).toBe(ROW_HEIGHT);
  });

  it('gives a token a further row for each variant drawn under it', () => {
    const withVariants = new Map(tokenMap).set('--a', { ...tok('--a'), variants: [tok('--a'), tok('--a')] });
    expect(slotHeight('--a', collectionMap, none, withVariants)).toBe(3 * ROW_HEIGHT);
  });

  it('adds the gap to a collapsed collection, and the strip only when it resolves more than one colour', () => {
    expect(slotHeight('ramp', collectionMap, none, tokenMap)).toBe(56 + 5 + COLL_GAP);
    expect(slotHeight('space', collectionMap, none, tokenMap)).toBe(56 + COLL_GAP);
  });

  it('grows an expanded collection by its rows, and by its scope label when it has one', () => {
    const expanded = new Set(['ramp', 'space']);
    expect(slotHeight('ramp', collectionMap, expanded, tokenMap)).toBe(57 + 66 + COLL_GAP);
    const scoped = new Map(collectionMap).set('space', coll('space', spaces.tokens, { scopeLabel: '[data-theme="dark"]' }));
    expect(slotHeight('space', scoped, expanded, tokenMap)).toBe(57 + 23 + 44 + COLL_GAP);
  });

  it('sizes a composite by its parameter rows, and shrinks it when folded', () => {
    // A font has five parameters: 16 + 36 + 8 + 5 × 31, then the 16px gap.
    expect(slotHeight('--type-body', collectionMap, none, tokenMap)).toBe(215 + 16);
    expect(slotHeight('--type-body', collectionMap, none, tokenMap, new Set(['--type-body']))).toBe(52 + 16);
  });
});

describe('deriveYPositions', () => {
  it('stacks slots from the top, each by its own height', () => {
    const ys = deriveYPositions(['--a', 'ramp', '--b', 'space'], collectionMap, new Set(['space']), tokenMap);
    const rampH = 56 + 5 + COLL_GAP;
    expect([...ys.entries()]).toEqual([
      ['--a', 0],
      ['ramp', ROW_HEIGHT],
      ['--b', ROW_HEIGHT + rampH],
      ['space', ROW_HEIGHT + rampH + ROW_HEIGHT],
    ]);
  });

  it('is empty for an empty column', () => {
    expect(deriveYPositions([], collectionMap, none, tokenMap).size).toBe(0);
  });
});

describe('findSlot', () => {
  const order = ['--a', 'ramp', '--b'];   // slots: 0–74, 74–151, 151–225

  it('puts a card dragged above a slot\'s midpoint before it, and below it after', () => {
    expect(findSlot(0, order, collectionMap, none, tokenMap)).toBe(0);
    expect(findSlot(36, order, collectionMap, none, tokenMap)).toBe(0);
    expect(findSlot(38, order, collectionMap, none, tokenMap)).toBe(1);
  });

  it('measures a tall collection by its own midpoint', () => {
    const mid = ROW_HEIGHT + (56 + 5 + COLL_GAP) / 2;
    expect(findSlot(mid - 1, order, collectionMap, none, tokenMap)).toBe(1);
    expect(findSlot(mid + 1, order, collectionMap, none, tokenMap)).toBe(2);
  });

  it('appends when dragged below everything', () => {
    expect(findSlot(10_000, order, collectionMap, none, tokenMap)).toBe(3);
  });
});

describe('findDropCollectionId', () => {
  const nodes = [
    { id: '--a',   type: 'tokenNode',      position: { x: 0, y: 0 },   data: {} },
    { id: 'ramp',  type: 'collectionNode', position: { x: 0, y: 74 },  data: { cardWidth: 200 } },
    { id: 'space', type: 'collectionNode', position: { x: 320, y: 0 }, data: {} },
  ];

  it('finds the collection card under the point, ignoring plain tokens', () => {
    expect(findDropCollectionId({ x: 100, y: 100 }, nodes, collectionMap, none, tokenMap)).toBe('ramp');
    expect(findDropCollectionId({ x: 100, y: 10 }, nodes, collectionMap, none, tokenMap)).toBeNull();
  });

  it('measures the card by its own width and by its height without the trailing gap', () => {
    expect(findDropCollectionId({ x: 201, y: 100 }, nodes, collectionMap, none, tokenMap)).toBeNull();
    const cardH = 56 + 5;
    expect(findDropCollectionId({ x: 100, y: 74 + cardH }, nodes, collectionMap, none, tokenMap)).toBe('ramp');
    expect(findDropCollectionId({ x: 100, y: 74 + cardH + 1 }, nodes, collectionMap, none, tokenMap)).toBeNull();
  });

  it('falls back to the default card width', () => {
    expect(findDropCollectionId({ x: 320 + 240, y: 10 }, nodes, collectionMap, none, tokenMap)).toBe('space');
    expect(findDropCollectionId({ x: 320 + 241, y: 10 }, nodes, collectionMap, none, tokenMap)).toBeNull();
  });
});

describe('layoutYPositions', () => {
  const ctx = { collectionMap, expandedCollections: none, tokenMap };
  const orders = new Map([[0, ['--a', 'ramp', '--b']], [1, ['space']]]);

  it('lays out every column from its own top', () => {
    const ys = layoutYPositions(1, l => orders.get(l) ?? [], null, ctx);
    expect(ys.get('--a')).toBe(0);
    expect(ys.get('space')).toBe(0);
  });

  it('closes the gap a hidden node leaves, without touching the stored order', () => {
    const ys = layoutYPositions(1, l => orders.get(l) ?? [], new Set(['ramp']), ctx);
    expect(ys.get('--b')).toBe(ROW_HEIGHT);
    expect(ys.has('ramp')).toBe(false);
    expect(orders.get(0)).toEqual(['--a', 'ramp', '--b']);
  });
});

describe('columnBottoms', () => {
  const ctx = { collectionMap, expandedCollections: none, tokenMap };

  it('reserves one row for an empty column', () => {
    expect(columnBottoms(1, [], [], null, ctx).get(1)).toBe(ROW_HEIGHT);
  });

  it('sums the slots of what is in the column, and follows the last visible card', () => {
    const a = tok('--a'); const b = tok('--b');
    const all = columnBottoms(0, [a, b], [ramp], null, ctx).get(0);
    expect(all).toBe(2 * ROW_HEIGHT + 56 + 5 + COLL_GAP);
    expect(columnBottoms(0, [a, b], [ramp], new Set(['ramp', '--b']), ctx).get(0)).toBe(ROW_HEIGHT);
  });
});

describe('seedPositions', () => {
  const t = [tok('--b', 0), tok('--a', 0), tok('--z', 1)];

  it('puts each token in its column, one row apart, in the sort mode\'s order', () => {
    const alpha = seedPositions(t, new Map(), () => 'alpha');
    expect(alpha.get('--a')).toEqual({ x: 0, y: 0 });
    expect(alpha.get('--b')).toEqual({ x: 0, y: ROW_HEIGHT });
    expect(alpha.get('--z')).toEqual({ x: COL_WIDTH, y: 0 });
  });

  it('keeps the stored order in Explicit, new tokens after', () => {
    const explicit = seedPositions(t, new Map([[0, ['--a']]]), () => 'explicit');
    expect(explicit.get('--a')!.y).toBe(0);
    expect(explicit.get('--b')!.y).toBe(ROW_HEIGHT);
  });
});

describe('newCardTop', () => {
  const ctx = { collectionMap, expandedCollections: none, tokenMap };

  it('is the top of an empty column, where nothing sits yet', () => {
    expect(newCardTop(1, [tok('--a', 0)], [], null, ctx)).toBe(0);
  });

  it('is just under the last visible card', () => {
    expect(newCardTop(0, [tok('--a'), tok('--b')], [ramp], null, ctx)).toBe(2 * ROW_HEIGHT + 56 + 5 + COLL_GAP);
    expect(newCardTop(0, [tok('--a'), tok('--b')], [ramp], new Set(['ramp']), ctx)).toBe(2 * ROW_HEIGHT);
  });

  it('is the top again once every card in the column is hidden', () => {
    expect(newCardTop(0, [tok('--a')], [], new Set(['--a']), ctx)).toBe(0);
  });
});

describe('followVariantCards', () => {
  const card = (id: string, y: number, data: object = {}) => ({ id, position: { x: 320, y }, data });

  it('sets each variant card one row under its token\'s card, in order', () => {
    const out = followVariantCards([
      card('--a', 500),
      card('--a@dark|', 0, { variantOf: '--a', variantIndex: 0 }),
      card('--a@x|', 0, { variantOf: '--a', variantIndex: 1 }),
    ]);
    expect(out.map(n => n.position.y)).toEqual([500, 500 + ROW_HEIGHT, 500 + 2 * ROW_HEIGHT]);
    expect(out[1].position.x).toBe(320);
  });

  it('leaves every other node, and a variant whose token is gone, where it is', () => {
    const lone = card('--b@dark|', 7, { variantOf: '--b', variantIndex: 0 });
    const other = card('--c', 9);
    const out = followVariantCards([lone, other]);
    expect(out[0]).toBe(lone);
    expect(out[1]).toBe(other);
  });
});

describe('columnStarts', () => {
  it('lays equal columns out like layoutColumns, and folds the collapsed ones to the strip', () => {
    expect(columnStarts([false, false, false], opts)).toEqual([0, 320, 640]);
    expect(columnStarts([false, true, false], opts)).toEqual([0, 320, 320 + COLUMN_COLLAPSED_W + 80]);
    expect(columnStarts([], opts)).toEqual([]);
  });
});
