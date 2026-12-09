// detectCollections — auto-grouping ≥3 tokens sharing a prefix + scale step.
import { describe, it, expect } from 'vitest';
import { detectCollections, inferTokenType, type TokenEntry } from '../src/tokenParser';

function makeEntry(name: string, rawValue: string, file = 'test.css'): TokenEntry {
  return { name, rawValue, refs: [], file, level: 0, type: inferTokenType(name, rawValue) };
}

function makeMap(entries: TokenEntry[]): Map<string, TokenEntry> {
  return new Map(entries.map(t => [t.name, t]));
}

describe('detectCollections — numeric/t-shirt scales (unchanged)', () => {
  it('still groups a numeric shade ramp', () => {
    const map = makeMap([
      makeEntry('--shade-neutral-50', '#f0f0f0'),
      makeEntry('--shade-neutral-100', '#e5e6e6'),
      makeEntry('--shade-neutral-200', '#c6c7c7'),
    ]);
    const collections = detectCollections(map);
    expect(collections).toHaveLength(1);
    expect(collections[0].prefix).toBe('--shade-neutral');
    expect(collections[0].tokens).toHaveLength(3);
  });

  it('still groups t-shirt sized tokens', () => {
    const map = makeMap([
      makeEntry('--space-sm', '4px'),
      makeEntry('--space-md', '8px'),
      makeEntry('--space-lg', '16px'),
    ]);
    expect(detectCollections(map)).toHaveLength(1);
  });
});

describe('detectCollections — font/typography attribute sets (bug fix)', () => {
  it('groups --font-h1-family/-size/-weight/-line-height into one set', () => {
    const map = makeMap([
      makeEntry('--font-h1-family', 'Inter, sans-serif'),
      makeEntry('--font-h1-size', '36px'),
      makeEntry('--font-h1-weight', '700'),
      makeEntry('--font-h1-line-height', '43px'),
    ]);
    const collections = detectCollections(map);
    expect(collections).toHaveLength(1);
    expect(collections[0].prefix).toBe('--font-h1');
    expect(collections[0].tokens.map(t => t.name).sort()).toEqual([
      '--font-h1-family', '--font-h1-line-height', '--font-h1-size', '--font-h1-weight',
    ]);
  });

  it('groups a multi-segment font prefix like --font-code-small', () => {
    const map = makeMap([
      makeEntry('--font-code-small-family', "'JetBrains Mono', monospace"),
      makeEntry('--font-code-small-size', '14px'),
      makeEntry('--font-code-small-weight', '500'),
    ]);
    const collections = detectCollections(map);
    expect(collections).toHaveLength(1);
    expect(collections[0].prefix).toBe('--font-code-small');
  });

  it('categorises the font set as text via its representative member', () => {
    const map = makeMap([
      makeEntry('--font-h1-family', 'Inter, sans-serif'),
      makeEntry('--font-h1-size', '36px'),
      makeEntry('--font-h1-weight', '700'),
    ]);
    expect(detectCollections(map)[0].type).toBe('text');
  });

  it('does not group unrelated tokens that happen to share a prefix', () => {
    const map = makeMap([
      makeEntry('--btn-primary-bg', '#1683ff'),
      makeEntry('--btn-primary-text', '#ffffff'),
      makeEntry('--btn-primary-border', '#004db3'),
    ]);
    expect(detectCollections(map)).toHaveLength(0);
  });

  it('still requires at least 3 members', () => {
    const map = makeMap([
      makeEntry('--font-h2-family', 'Inter, sans-serif'),
      makeEntry('--font-h2-size', '32px'),
    ]);
    expect(detectCollections(map)).toHaveLength(0);
  });
});
