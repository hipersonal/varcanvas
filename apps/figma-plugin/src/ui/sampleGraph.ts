// A small graph in the shape the canvas draws, standing in for the file's
// variables until the Variables adapter (VAR-208) produces the real one.
//
// It goes through the SAME shared pieces the VS Code app uses (the token and
// collection types, `buildEdges`) so that the scaffold exercises the shared
// code path rather than a lookalike.

import type { Edge, Node } from '@xyflow/react';
import type { CollectionEntry, TokenEntry } from '@varcanvas/ui/types';
import { buildEdges } from '@varcanvas/ui/utils/buildEdges';
import { setMatches, tokenMatches } from '@varcanvas/ui/utils/tokenSearch';
import type { CategoryId } from '@varcanvas/ui/utils/categories';
import { collHeight } from '@varcanvas/ui/utils/columnLayout';
import { GHOST_OPACITY } from '@varcanvas/ui/utils/ghosts';
import { chainNames, type ChainFilter } from './chainGhosts';
import { CARD_SIZE, expectedSize } from './graphToCanvas';
import { setInCategories, tokenInCategories } from './figmaCategories';
import { commonPath, pathOf, pathsByName, valueShown } from './variablePath';

const COLUMN = 320;
const noop = () => {};

const token = (name: string, rawValue: string, level: number, over: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue, level, type: 'color', dtcgType: 'color', file: 'Variables',
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]), ...over,
});

const BLUES = [
  token('--color-blue-100', '#dce8ff', 0),
  token('--color-blue-300', '#73b5ff', 0),
  token('--color-blue-500', '#1683ff', 0),
  token('--color-blue-700', '#004db3', 0),
  token('--color-blue-900', '#001f5c', 0),
];

const BLUE_SET: CollectionEntry = {
  id: '--color-blue', prefix: '--color-blue', label: 'color-blue', tokens: BLUES,
  type: 'color', level: 0, file: 'Variables',
};

const SINGLES = [
  token('--brand-primary', 'var(--color-blue-500)', 1),
  token('--btn-bg',        'var(--brand-primary)',  2),
];

const PATHS = pathsByName([...SINGLES, ...BLUES]);

export interface SampleGraph { nodes: Node[]; edges: Edge[] }

export function buildSampleGraph(opts: {
  expanded: boolean; onToggle: () => void; search?: readonly string[]; categories?: ReadonlySet<CategoryId>;
  /** Highlight Token Chain, as on the real canvas. */
  chain?: ChainFilter;
}): SampleGraph {
  // The same keyword and category rules as the real canvas.
  const terms = opts.search ?? [];
  const cats = opts.categories ?? new Set<CategoryId>();
  const chain = opts.chain ? chainNames(SINGLES, [BLUE_SET], opts.chain.seeds) : undefined;
  const hide = !!chain && !!opts.chain?.hideGhosts;
  const ghostStyle = (inside: boolean) => (chain && !inside
    ? { style: { opacity: GHOST_OPACITY, ...(opts.chain?.locked ? { pointerEvents: 'none' as const } : {}) } } : {});
  const singles = SINGLES.filter(t => tokenMatches(t, terms) && tokenInCategories(t, cats) && (!hide || chain!.has(t.name)));
  const setInChain = BLUES.some(t => !chain || chain.has(t.name));
  const sets = setMatches(BLUE_SET, terms) && setInCategories(BLUE_SET, cats) && (!hide || setInChain) ? [BLUE_SET] : [];
  const toCard = new Map(BLUES.map(t => [t.name, BLUE_SET.id] as const));
  const edges = buildEdges(singles, sets, toCard, noop, undefined, [], new Set(opts.expanded ? [BLUE_SET.id] : []));

  const nodes: Node[] = [
    ...sets.map((): Node => ({
      id: BLUE_SET.id, type: 'collectionNode', position: { x: 0, y: 0 },
      ...ghostStyle(setInChain),
      ...expectedSize(collHeight(BLUES.length, opts.expanded, true, false)),
      data: {
        ...BLUE_SET, expanded: opts.expanded, resolvedColors: BLUES.map(t => t.rawValue), onToggle: opts.onToggle,
        displayLabel: commonPath(BLUES.map(pathOf)),
        displayMembers: BLUES.map(t => ({ name: pathOf(t), value: valueShown(t, PATHS) })),
      },
    })),
    ...singles.map((t): Node => ({
      id: t.name, type: 'tokenNode', position: { x: t.level * COLUMN, y: 0 }, ...CARD_SIZE, ...ghostStyle(!chain || chain.has(t.name)),
      data: { ...t, displayName: pathOf(t), displayRef: PATHS.get(t.refs[0]), sampleColor: '#1683ff', onFieldChange: noop },
    })),
  ];
  return { nodes, edges };
}
