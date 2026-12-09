import { describe, it, expect } from 'vitest';
import { buildTokenLookup } from './tokenLookup';
import { resolveEntryColor } from './tokenColor';
import { projectCollections, projectTokens } from './variantView';
import type { CollectionEntry, TokenEntry } from '../types';

const tok = (name: string, rawValue: string, over: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
  file: 'tokens.css', level: 0, selector: ':root', scopeKind: 'base', ...over,
});
const dark = (rawValue: string) => ({ selector: '[data-theme="dark"]', file: 'tokens.css', rawValue, scopeKind: 'theme' as const, theme: 'dark' });

const neutral = tok('--shade-neutral-900', '#2b2b2b');
const bar = tok('--bottombar-bg', 'var(--surface-sidebar)', { level: 2, otherDecls: [dark('var(--shade-neutral-900)')] });
const sidebar = tok('--surface-sidebar', '#ffffff', { level: 1, otherDecls: [dark('#2b2b2b')] });
const graph = { tokens: [neutral, sidebar, bar], collections: [] as CollectionEntry[] };

describe('buildTokenLookup', () => {
  const picked = new Set(['theme:dark']);
  const view = { tokens: projectTokens(graph.tokens, picked, 'light'), collections: [] as CollectionEntry[] };

  it('drops, from the view, a token the picked variant does not declare', () => {
    expect(view.tokens.map(t => t.name)).toEqual(['--surface-sidebar', '--bottombar-bg']);
  });

  it('still resolves a reference to such a token, to its base value', () => {
    const lookup = buildTokenLookup(view, graph);
    expect(lookup.get('--shade-neutral-900')?.rawValue).toBe('#2b2b2b');
    expect(resolveEntryColor(lookup.get('--bottombar-bg')!, lookup)).toBe('#2b2b2b');
  });

  it('keeps the picked variant\'s value for a name it does declare', () => {
    const lookup = buildTokenLookup(view, graph);
    expect(lookup.get('--surface-sidebar')?.rawValue).toBe('#2b2b2b');
  });

  it('is the graph itself, by name, with nothing picked', () => {
    const lookup = buildTokenLookup({ tokens: graph.tokens, collections: [] }, graph);
    expect([...lookup.keys()]).toEqual(['--shade-neutral-900', '--surface-sidebar', '--bottombar-bg']);
  });

  it('reaches the members of a set the variant leaves out, base card first', () => {
    const ramp: CollectionEntry = {
      id: '--grey', prefix: '--grey', label: 'grey', type: 'color', level: 0, file: 'tokens.css',
      tokens: [tok('--grey-100', '#eee'), tok('--grey-900', '#111')],
    };
    const g = { tokens: [bar], collections: [ramp] };
    const v = { tokens: projectTokens(g.tokens, picked, 'light'), collections: projectCollections(g.collections, picked, 'light') };
    expect(v.collections).toHaveLength(0);
    expect(buildTokenLookup(v, g).get('--grey-900')?.rawValue).toBe('#111');
  });
});
