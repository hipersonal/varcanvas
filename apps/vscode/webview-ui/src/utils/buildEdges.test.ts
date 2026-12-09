import { describe, it, expect } from 'vitest';
import { aboveLines, buildEdges, CARD_Z, EDGE_SELECTED_Z, GROUP_HOVER_Z, GROUP_Z, groupZ, raiseSelected, converterNodeId, EDGE_Z, generatorEdgeId } from './buildEdges';
import type { CollectionEntry, TokenEntry } from '../types';

const tok = (name: string, rawValue: string, over: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
  file: 'tokens.css', level: 0, type: 'color', ...over,
});

const STEPS = ['50', '500', '900'];
const brand = STEPS.map(s => tok(`--color-brand-${s}`, '#123456'));
const brandCard: CollectionEntry = {
  id: '--color-brand', prefix: '--color-brand', label: 'color-brand', tokens: brand,
  type: 'color', level: 0, file: 'tokens.css',
};

// light: 50 → brand-50 … ; dark: 50 → brand-900 … (reversed)
const light = STEPS.map((s) => tok(`--color-primary-${s}`, `var(--color-brand-${s})`, { level: 1 }));
const dark  = STEPS.map((s, i) => tok(
  `--color-primary-${s}`, `var(--color-brand-${STEPS[STEPS.length - 1 - i]})`,
  { level: 1, theme: 'dark', selector: '[data-theme="dark"]', scopeKind: 'theme' },
));
const lightCard: CollectionEntry = {
  id: '--color-primary', prefix: '--color-primary', label: 'color-primary', tokens: light,
  type: 'color', level: 1, file: 'tokens.css', scope: ':root', scopeLabel: ':root',
};
const darkCard: CollectionEntry = {
  id: '--color-primary@dark', prefix: '--color-primary', label: 'color-primary', tokens: dark,
  type: 'color', level: 1, file: 'tokens.css', scope: '[data-theme="dark"]', theme: 'dark', scopeLabel: '[data-theme="dark"]',
};

const noop = () => {};
// A name resolves to the BASE card, as App's tokenToCollectionId does.
const toCard = new Map<string, string>([
  ...brand.map(t => [t.name, brandCard.id] as [string, string]),
  ...light.map(t => [t.name, lightCard.id] as [string, string]),
]);

describe('buildEdges — one card per scope (VAR-166 groundwork)', () => {
  const edges = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop);
  const into = (card: string) => edges.filter(e => e.target === card);

  it('gives the dark card its own inbound edges, not the light card', () => {
    expect(into(darkCard.id)).toHaveLength(3);
    expect(into(lightCard.id)).toHaveLength(3);
  });

  it('draws the reversal: dark step 50 is fed by brand 900', () => {
    const edge = into(darkCard.id).find(e => e.targetHandle === '--color-primary-50');
    expect(edge?.source).toBe(brandCard.id);
    expect(edge?.sourceHandle).toBe('--color-brand-900');
  });

  it('keeps the light card wired straight through', () => {
    const edge = into(lightCard.id).find(e => e.targetHandle === '--color-primary-50');
    expect(edge?.sourceHandle).toBe('--color-brand-50');
  });

  it('gives every edge a distinct id', () => {
    expect(new Set(edges.map(e => e.id)).size).toBe(edges.length);
  });
});

describe('buildEdges — individual tokens are unchanged', () => {
  it('wires a token to the token it references', () => {
    const a = tok('--a', '#fff');
    const b = tok('--b', 'var(--a)');
    const [edge] = buildEdges([a, b], [], new Map(), noop);
    expect(edge).toMatchObject({ source: '--a', target: '--b', sourceHandle: 'source', targetHandle: 'target' });
  });

  it('drops a reference to something that is not on the canvas', () => {
    expect(buildEdges([tok('--b', 'var(--missing)')], [], new Map(), noop)).toEqual([]);
  });
});

describe('buildEdges — converters (VAR-166)', () => {
  const conv = { id: 'rev:--color-primary|[data-theme="dark"]', sourceId: brandCard.id, targetId: darkCard.id };
  const edges = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop, new Set(), [conv]);
  const node = converterNodeId(conv.id);

  it('routes the input set through the converter into the output set', () => {
    const into = edges.find(e => e.target === node);
    const out  = edges.find(e => e.source === node);
    expect(into).toMatchObject({ source: brandCard.id, sourceHandle: 'source', targetHandle: 'target' });
    expect(out).toMatchObject({ target: darkCard.id, sourceHandle: 'source', targetHandle: 'target' });
  });

  it('marks both converter edges so severing them can untrack it', () => {
    const own = edges.filter(e => e.source === node || e.target === node);
    expect(own).toHaveLength(2);
    expect(own.every(e => e.data?.converterId === conv.id)).toBe(true);
  });

  it('fades the direct member links between the same two sets, and only those', () => {
    const direct = edges.filter(e => e.source === brandCard.id && e.target === darkCard.id);
    expect(direct).toHaveLength(3);
    expect(direct.every(e => e.data?.faded)).toBe(true);
    const light = edges.filter(e => e.target === lightCard.id);
    expect(light.every(e => !e.data?.faded)).toBe(true);
  });

  it('draws nothing for a converter whose end is not on the canvas', () => {
    const gone = buildEdges([], [brandCard, lightCard], toCard, noop, new Set(), [conv]);
    expect(gone.some(e => e.source === node || e.target === node)).toBe(false);
  });

  it('gives every edge a distinct id', () => {
    expect(new Set(edges.map(e => e.id)).size).toBe(edges.length);
  });
});

describe('buildEdges — collapsed sets are abridged', () => {
  // A lone token feeding one member of the light card, to show lines that stay.
  const lone = tok('--page-bg', 'var(--color-primary-50)', { level: 2 });
  const toCardWithLone = new Map(toCard);
  const build = (open: string[]) =>
    buildEdges([lone], [brandCard, lightCard], toCardWithLone, noop, undefined, [], new Set(open));

  it('joins two collapsed sets with one diamond-to-diamond line', () => {
    const edges = build([]).filter(e => e.target === lightCard.id);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      source: brandCard.id, sourceHandle: 'source', targetHandle: 'target',
      deletable: false, reconnectable: false, data: { abridged: true, links: 3 },
    });
  });

  it('carries no sever action it could not honour', () => {
    expect(build([]).find(e => e.data?.abridged)?.id).toMatch(/\[set\]$/);
  });

  it('draws every member link once either set is open', () => {
    for (const open of [[brandCard.id], [lightCard.id], [brandCard.id, lightCard.id]]) {
      const edges = build(open).filter(e => e.target === lightCard.id);
      expect(edges).toHaveLength(3);
      expect(edges.some(e => e.data?.abridged)).toBe(false);
    }
  });

  it('fans lines from a collapsed set\'s own connector out to a lone token', () => {
    const edge = build([]).find(e => e.target === lone.name);
    expect(edge).toMatchObject({ source: lightCard.id, sourceHandle: '--color-primary-50', targetHandle: 'target' });
  });

  it('draws every member link when expansion is not tracked', () => {
    const edges = buildEdges([], [brandCard, lightCard], toCard, noop).filter(e => e.target === lightCard.id);
    expect(edges).toHaveLength(3);
  });

  it('gives every edge a distinct id', () => {
    const edges = build([]);
    expect(new Set(edges.map(e => e.id)).size).toBe(edges.length);
  });
});

describe('buildEdges — a converter that is waiting for sets', () => {
  const lines = (conv: { sourceId?: string; targetId?: string }) =>
    buildEdges([], [brandCard, lightCard], toCard, noop, undefined, [{ id: 'conv:aaaa1111', ...conv }])
      .filter(e => e.data?.converterId);

  it('draws no line at all while empty', () => {
    expect(lines({})).toEqual([]);
  });

  it('draws only the side that has a set', () => {
    const input = lines({ sourceId: brandCard.id });
    expect(input.map(e => [e.source, e.target])).toEqual([[brandCard.id, converterNodeId('conv:aaaa1111')]]);
    const output = lines({ targetId: lightCard.id });
    expect(output.map(e => [e.source, e.target])).toEqual([[converterNodeId('conv:aaaa1111'), lightCard.id]]);
  });

  it('leaves the member links at full strength, since nothing explains them yet', () => {
    const all = buildEdges([], [brandCard, lightCard], toCard, noop, undefined, [{ id: 'conv:aaaa1111', sourceId: brandCard.id }]);
    expect(all.filter(e => e.target === lightCard.id && !e.data?.converterId).every(e => !e.data?.faded)).toBe(true);
  });

  it('draws nothing for one whose attached set is not on the canvas', () => {
    expect(lines({ sourceId: '--gone', targetId: lightCard.id })).toEqual([]);
  });
});

describe('buildEdges — a generated set (VAR-33)', () => {
  const seed = { name: '--blue-seed', rawValue: '#006eff', refs: [] as string[], file: 'a.css', level: 0 } as never;
  const target = { ...darkCard, id: '--global-blue' } as typeof darkCard;
  const gen = { id: 'conv:aaaa1111', seedId: '--blue-seed', targetId: target.id };
  const lines = (generators: Parameters<typeof buildEdges>[7], tokens = [seed], cards = [target]) =>
    buildEdges(tokens, cards, toCard, noop, new Set(), [], undefined, generators);

  it('is one line from the seed token\'s connector to the set\'s input, with no node between', () => {
    const edges = lines([gen]);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      id: generatorEdgeId(gen.id), source: '--blue-seed', sourceHandle: 'source',
      target: target.id, targetHandle: 'target', data: { converterId: gen.id },
    });
  });

  it('leaves from a member handle when the seed is drawn inside a set\'s card', () => {
    const edges = lines([{ ...gen, seedId: brandCard.id, seedHandle: '--color-brand-500' }], [], [brandCard, target]);
    expect(edges.find(e => e.id === generatorEdgeId(gen.id))).toMatchObject({ source: brandCard.id, sourceHandle: '--color-brand-500' });
  });

  it('draws nothing while the seed or the set is not on the canvas', () => {
    expect(lines([gen], [])).toEqual([]);
    expect(lines([gen], [seed], [])).toEqual([]);
  });

  it('draws nothing for a set generated from itself', () => {
    expect(lines([{ ...gen, seedId: target.id }], [], [target])).toEqual([]);
  });
});

describe('buildEdges — cards folded into a file group (VAR-128)', () => {
  const GROUP = 'fg:0:tokens.css';
  const folded = new Map([[brandCard.id, GROUP], ['--color-brand-50', GROUP], ['--color-brand-500', GROUP], ['--color-brand-900', GROUP]]);
  const open = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop);
  const shut = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop, undefined, [], undefined, [], folded);

  it('leaves lines that touch nothing folded as they are', () => {
    expect(shut.filter(e => e.source !== GROUP && e.target !== GROUP)).toEqual(open.filter(e => !folded.has(e.source) && !folded.has(e.target)));
  });

  it('ends a line from a folded card at the group, on the handle of the card it left', () => {
    const lines = shut.filter(e => e.source === GROUP);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every(e => e.sourceHandle?.startsWith('--color-brand'))).toBe(true);
    expect(shut.some(e => e.source === brandCard.id)).toBe(false);
  });

  it('draws lines that would fall on top of each other once, with how many they are, and nothing to sever', () => {
    const user = tok('--user', 'color-mix(in srgb, var(--color-brand-50), var(--color-brand-900))');
    const lines = buildEdges([user], [brandCard], new Map([...toCard, ...brand.map(t => [t.name, brandCard.id] as const)]), noop, undefined, [], undefined, [], folded)
      .filter(e => e.source === GROUP && e.target === '--user');
    expect(lines).toHaveLength(1);
    expect(lines[0].data).toMatchObject({ abridged: true, links: 2 });
    expect(lines[0].deletable).toBe(false);
  });

  it('keeps a line to each card of an open set that it reaches, one per connector', () => {
    expect(shut.filter(e => e.source === GROUP && e.target === lightCard.id)).toHaveLength(3);
  });

  it('draws nothing for a line between two cards in the same group', () => {
    const both = new Map([...folded, [lightCard.id, GROUP], ...light.map(t => [t.name, GROUP] as const)]);
    const all = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop, undefined, [], undefined, [], both);
    expect(all.some(e => e.source === GROUP && e.target === GROUP)).toBe(false);
  });

  it('restores the lines to the cards when nothing is folded', () => {
    expect(buildEdges([], [brandCard, lightCard, darkCard], toCard, noop, undefined, [], undefined, [], new Map())).toEqual(open);
  });
});

describe('buildEdges — a token\'s variants drawn beside it', () => {
  const noDelete = () => {};
  const darkOf = (t: TokenEntry, rawValue: string, key = 'dark|'): TokenEntry =>
    ({ ...t, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]), theme: 'dark', variantKey: key });

  const grey = tok('--grey-900', '#111');
  const white = tok('--white', '#fff');
  const surfaceBase = tok('--surface', 'var(--white)', { level: 1 });
  const surface = { ...surfaceBase, variants: [darkOf(surfaceBase, 'var(--grey-900)')] };

  it('draws a variant\'s references onto its own card', () => {
    const edges = buildEdges([white, grey, surface], [], new Map(), noDelete);
    const into = (target: string) => edges.filter(e => e.target === target).map(e => e.source);
    expect(into('--surface')).toEqual(['--white']);
    expect(into('--surface@dark|')).toEqual(['--grey-900']);
  });

  it('draws it from the same variant of the source when that has one', () => {
    const greyBase = tok('--grey-900', '#111');
    const greyWithDark = { ...greyBase, variants: [darkOf(greyBase, '#eee')] };
    const edges = buildEdges([white, greyWithDark, surface], [], new Map(), noDelete);
    expect(edges.filter(e => e.target === '--surface@dark|').map(e => e.source)).toEqual(['--grey-900@dark|']);
  });

  it('is unchanged for a token with no variants', () => {
    const plain = buildEdges([white, grey, surfaceBase], [], new Map(), noDelete);
    expect(plain.map(e => [e.source, e.target])).toEqual([['--white', '--surface']]);
  });

  // `:root { --panel: var(--surface) }` declares nothing in Dark, so in Dark it reads
  // the dark --surface: a dotted line beside the solid one from the light value.
  describe('a base token reading a token with variants', () => {
    const panel = tok('--panel', 'var(--surface)', { level: 2 });
    const lines = (edges: ReturnType<typeof buildEdges>, target: string) =>
      edges.filter(e => e.target === target).map(e => [e.source, !!e.data?.inherited]);

    it('is fed by every variant of the source, the ones it inherits dotted', () => {
      const edges = buildEdges([white, grey, surface, panel], [], new Map(), noDelete, undefined, [], undefined, [], undefined, 'light');
      expect(lines(edges, '--panel')).toEqual([['--surface', false], ['--surface@dark|', true]]);
    });

    it('takes the line solid when it is the only one drawn, as under the Dark filter', () => {
      const darkSurface = { ...surfaceBase, rawValue: 'var(--grey-900)', refs: ['--grey-900'], theme: 'dark',
        otherDecls: [{ selector: ':root', file: 'tokens.css', rawValue: 'var(--white)', scopeKind: 'base' as const }] };
      const edges = buildEdges([grey, darkSurface, panel], [], new Map(), noDelete, undefined, [], undefined, [], undefined, 'light');
      expect(lines(edges, '--panel')).toEqual([['--surface', false]]);
    });

    it('is not fed by a variant it declares a value of its own in', () => {
      const own = { ...panel, variants: [darkOf(panel, 'var(--grey-900)')] };
      const edges = buildEdges([white, grey, surface, own], [], new Map(), noDelete, undefined, [], undefined, [], undefined, 'light');
      expect(lines(edges, '--panel')).toEqual([['--surface', false]]);
      expect(lines(edges, '--panel@dark|')).toEqual([['--grey-900', false]]);
    });

    it('inherits a breakpoint the same way', () => {
      const gap = tok('--gap', '8px');
      const wide = { ...gap, variants: [{ ...gap, rawValue: '16px', media: ['(min-width: 768px)'], variantKey: 'light|(min-width: 768px)' }] };
      const pad = tok('--pad', 'var(--gap)', { level: 1 });
      const edges = buildEdges([wide, pad], [], new Map(), noDelete, undefined, [], undefined, [], undefined, 'light');
      expect(lines(edges, '--pad')).toEqual([['--gap', false], ['--gap@light|(min-width: 768px)', true]]);
    });

    it('in a JSON project, where each theme is a build of its own, inherits nothing', () => {
      const lightPanel = { ...panel, theme: 'light' };
      const edges = buildEdges([white, grey, surface, lightPanel], [], new Map(), noDelete, undefined, [], undefined, [], undefined, 'light');
      expect(lines(edges, '--panel')).toEqual([['--surface', false]]);
    });
  });
});

describe('buildEdges — the stacking of lines', () => {
  it('draws every line above a file group\'s panel at rest, which is behind everything', () => {
    const a = tok('--a', '#111'); const b = tok('--b', 'var(--a)', { level: 1 });
    const edges = buildEdges([a, b], [], new Map(), () => {});
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.every(e => e.zIndex === EDGE_Z && EDGE_Z > GROUP_Z)).toBe(true);
  });

  it('keeps the folded and abridged lines at the same level', () => {
    const a = tok('--a', '#111'); const b = tok('--b', 'var(--a)', { level: 1 });
    const edges = buildEdges([a, b], [], new Map(), () => {}, undefined, [], undefined, [], new Map([['--a', 'fg:0:tokens.css']]));
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.every(e => e.zIndex === EDGE_Z)).toBe(true);
  });
});

describe('the stacking of lines, cards and connector circles', () => {
  it('puts a selected line above the others, and all lines below the cards', () => {
    const [plain, picked] = raiseSelected([{ id: 'a' }, { id: 'b', selected: true }] as Array<{ id: string; selected?: boolean; zIndex?: number }>);
    expect(plain.zIndex).toBeUndefined();
    expect(picked.zIndex).toBe(EDGE_SELECTED_Z);
    expect(EDGE_SELECTED_Z).toBeGreaterThan(EDGE_Z);
    expect(CARD_Z).toBeGreaterThan(EDGE_SELECTED_Z);
  });

  it('gives cards a z above the lines, and leaves a file group\'s panel where it is', () => {
    const [card, panel] = aboveLines([{ id: 'card' }, { id: 'panel', zIndex: -1 }] as Array<{ id: string; zIndex?: number }>);
    expect(card.zIndex).toBe(CARD_Z);
    expect(panel.zIndex).toBe(-1);
  });
});

describe('a hovered file group', () => {
  it('rises over every line, selected ones too, but stays under the cards', () => {
    expect(groupZ(true)).toBe(GROUP_HOVER_Z);
    expect(GROUP_HOVER_Z).toBeGreaterThan(EDGE_SELECTED_Z);
    expect(GROUP_HOVER_Z).toBeLessThan(CARD_Z);
  });

  it('goes back behind the lines when the pointer leaves', () => {
    expect(groupZ(false)).toBe(GROUP_Z);
    expect(GROUP_Z).toBeLessThan(EDGE_Z);
  });
});

describe('buildEdges — a converter on a loop', () => {
  const conv = { id: 'conv:loop0001', sourceId: brandCard.id, targetId: darkCard.id, loop: true };
  const edges = buildEdges([], [brandCard, lightCard, darkCard], toCard, noop, new Set(), [conv]);
  const node = converterNodeId(conv.id);

  it('marks both of its lines, and nothing else', () => {
    const own = edges.filter(e => e.source === node || e.target === node);
    expect(own).toHaveLength(2);
    expect(own.every(e => e.data?.loop)).toBe(true);
    expect(edges.filter(e => e.source !== node && e.target !== node).some(e => e.data?.loop)).toBe(false);
  });

  it('marks a generator\'s line too', () => {
    const gen = buildEdges([], [brandCard, darkCard], toCard, noop, new Set(), [], undefined,
      [{ id: 'g1', seedId: brandCard.id, targetId: darkCard.id, loop: true }]);
    expect(gen.find(e => e.data?.converterId === 'g1')?.data?.loop).toBe(true);
  });
});
