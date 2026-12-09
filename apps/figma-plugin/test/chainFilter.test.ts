// Highlight Token Chain: which cards stay at full strength while some are isolated.
import { describe, expect, it } from 'vitest';
import type { Node } from '@xyflow/react';
import type { TokenEntry, TokenGraph } from '@varcanvas/ui/types';
import { GHOST_OPACITY } from '@varcanvas/ui/utils/ghosts';
import { chainNames } from '../src/ui/chainGhosts';
import { graphToCanvas } from '../src/ui/graphToCanvas';

const tok = (name: string, rawValue: string, over: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue, level: 0, type: 'color', dtcgType: 'color', file: 'Global',
  refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]), ...over,
});

// blue <- brand <- button is one chain; ink stands alone.
const tokens = [tok('--blue', '#1683ff'), tok('--brand', 'var(--blue)'), tok('--button', 'var(--brand)'), tok('--ink', '#111111')];
const graph = { tokens, collections: [], files: ['Global'], tiers: {}, tflowCollections: [] } as unknown as TokenGraph;
const none = { expanded: new Set<string>(), onToggle: () => {} };
const cards = (c: ReturnType<typeof graphToCanvas>) => c.nodes.filter(n => n.type === 'tokenNode' || n.type === 'collectionNode');
const faint = (n: Node) => n.style?.opacity === GHOST_OPACITY;

describe('chainNames', () => {
  it('is the variables a card links to and the ones that link to it, through any number of others', () => {
    expect([...chainNames(tokens, [], new Set(['--brand']))!].sort()).toEqual(['--blue', '--brand', '--button']);
    expect([...chainNames(tokens, [], new Set(['--blue']))!].sort()).toEqual(['--blue', '--brand', '--button']);
  });

  it('is only the card itself when nothing links to it', () => {
    expect([...chainNames(tokens, [], new Set(['--ink']))!]).toEqual(['--ink']);
  });

  it('is undefined with nothing isolated, or with ids that are no variable', () => {
    expect(chainNames(tokens, [], new Set())).toBeUndefined();
    expect(chainNames(tokens, [], new Set(['column-header:Global']))).toBeUndefined();
  });

  it('takes a set for all its members, and a mode\'s card for its variable', () => {
    const members = [tok('--c-100', '#eee'), tok('--c-500', '#555')];
    const set = { id: '--c', tokens: members };
    const linked = [tok('--accent', 'var(--c-500)'), tok('--other', '#000')];
    expect([...chainNames(linked, [set], new Set(['--c']))!].sort()).toEqual(['--accent', '--c-100', '--c-500']);
    const themed = [{ ...tok('--surface', '#fff'), variants: [{ ...tok('--surface', '#000'), variantKey: 'dark' }] }];
    expect([...chainNames(themed, [], new Set(['--surface@dark']))!]).toEqual(['--surface']);
  });
});

describe('graphToCanvas with a chain', () => {
  it('draws everything at full strength when nothing is isolated', () => {
    expect(cards(graphToCanvas(graph, none)).some(faint)).toBe(false);
    expect(cards(graphToCanvas(graph, { ...none, chain: { seeds: new Set(), hideGhosts: false } })).some(faint)).toBe(false);
  });

  it('fades what is outside the chain of the card isolated', () => {
    const c = graphToCanvas(graph, { ...none, chain: { seeds: new Set(['--brand']), hideGhosts: false } });
    expect(cards(c).filter(faint).map(n => n.id)).toEqual(['--ink']);
    expect(cards(c)).toHaveLength(4);
  });

  it('takes a ghost out, and repacks the column, when the ghosts are hidden', () => {
    const c = graphToCanvas(graph, { ...none, chain: { seeds: new Set(['--ink']), hideGhosts: true } });
    expect(cards(c).map(n => n.id)).toEqual(['--ink']);
    expect(cards(c)[0].position.y).toBe(0);
    expect(cards(c).some(faint)).toBe(false);
  });

  it('can no longer be clicked on a ghost once the isolation is locked', () => {
    const live = graphToCanvas(graph, { ...none, chain: { seeds: new Set(['--brand']), hideGhosts: false } });
    const locked = graphToCanvas(graph, { ...none, chain: { seeds: new Set(['--brand']), hideGhosts: false, locked: true } });
    const ink = (c: typeof live) => c.nodes.find(n => n.id === '--ink')!.style;
    expect(ink(live)?.pointerEvents).toBeUndefined();
    expect(ink(locked)?.pointerEvents).toBe('none');
  });
});
