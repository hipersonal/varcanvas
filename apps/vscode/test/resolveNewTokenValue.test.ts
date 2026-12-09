// resolveNewTokenValue — Spike2/L12 drag-to-create-token initial value.
import { describe, it, expect } from 'vitest';
import { resolveNewTokenValue, type TokenEntry, type CollectionEntry } from '../src/tokenParser';

function makeEntry(name: string, level: number, type?: TokenEntry['type']): TokenEntry {
  return { name, rawValue: '#000000', refs: [], file: 'test.css', level, type };
}

function makeCollection(prefix: string, tokens: TokenEntry[]): CollectionEntry {
  return { id: prefix, prefix, label: prefix.replace(/^--/, ''), tokens, type: 'color', level: tokens[0].level, file: 'test.css' };
}

describe('resolveNewTokenValue', () => {
  it('references sourceRef directly when it names a real top-level token', () => {
    const graph = { tokens: [makeEntry('--color-blue-500', 0, 'color')], collections: [] };
    expect(resolveNewTokenValue(graph, 1, '--color-blue-500')).toBe('var(--color-blue-500)');
  });

  it('references sourceRef when it names a real collection-member token', () => {
    const member = makeEntry('--color-blue-300', 0, 'color');
    const graph = { tokens: [], collections: [makeCollection('--color-blue', [member])] };
    expect(resolveNewTokenValue(graph, 1, '--color-blue-300')).toBe('var(--color-blue-300)');
  });

  it('ignores a sourceRef that does not exist in the graph and falls back to the heuristic', () => {
    const graph = { tokens: [makeEntry('--color-blue-500', 0, 'color')], collections: [] };
    expect(resolveNewTokenValue(graph, 1, '--stale-token-name')).toBe('var(--color-blue-500)');
  });

  it('defaults to a grey literal at level 0 with no sourceRef', () => {
    const graph = { tokens: [], collections: [] };
    expect(resolveNewTokenValue(graph, 0)).toBe('#cccccc');
  });

  it('prefers a color token from the level below when no sourceRef is given', () => {
    const graph = {
      tokens: [
        makeEntry('--shade-neutral-500', 0, undefined),
        makeEntry('--color-blue-500', 0, 'color'),
      ],
      collections: [],
    };
    expect(resolveNewTokenValue(graph, 1)).toBe('var(--color-blue-500)');
  });

  it('falls back to any level-below token when none is typed color', () => {
    const graph = { tokens: [makeEntry('--spacing-8', 0, undefined)], collections: [] };
    expect(resolveNewTokenValue(graph, 1)).toBe('var(--spacing-8)');
  });

  it('falls back to the grey literal when the level below is empty', () => {
    const graph = { tokens: [makeEntry('--color-blue-500', 1, 'color')], collections: [] };
    expect(resolveNewTokenValue(graph, 1)).toBe('#cccccc');
  });
});
