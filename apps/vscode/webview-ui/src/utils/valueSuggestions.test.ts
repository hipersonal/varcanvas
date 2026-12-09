import { describe, it, expect } from 'vitest';
import { applySuggestion, buildSuggestionIndex, fragmentOf, matchPaths, matchSuggestions, suggestKindForToken } from './valueSuggestions';
import type { TokenEntry } from '../types';

const tok = (name: string, rawValue: string, dtcgType?: string, type?: TokenEntry['type']): TokenEntry =>
  ({ name, rawValue, refs: [], file: 'a.css', level: 0, dtcgType, type });

const index = buildSuggestionIndex([
  tok('--shadow-color', 'rgba(0,0,0,.2)', 'color', 'color'),
  tok('--space-4', '16px', 'dimension', 'spacing'),
  tok('--ff-body', 'Inter, sans-serif', 'fontFamily', 'text'),
  tok('--fw-heading', '700', 'fontWeight', 'text'),
  tok('--card-shadow', '0 1px 2px red', 'shadow', 'color'),
]);

describe('buildSuggestionIndex', () => {
  it('offers DTCG weight names with their number, and never the refused keywords', () => {
    const inserts = index.fontWeight.map(s => s.insert);
    expect(index.fontWeight.find(s => s.insert === 'semi-bold')?.hint).toBe('600');
    for (const refused of ['bolder', 'lighter', 'inherit']) { expect(inserts).not.toContain(refused); }
    expect(inserts).toContain('var(--fw-heading)');
  });

  it('offers only tokens of a fitting type, never composites', () => {
    expect(index.color.map(s => s.insert)).toContain('var(--shadow-color)');
    expect(index.color.map(s => s.insert)).not.toContain('var(--card-shadow)');
    expect(index.length.map(s => s.insert)).toEqual(['var(--space-4)']);
    expect(index.fontFamily.map(s => s.insert)).toContain('Inter, sans-serif');
  });
});

describe('matchSuggestions', () => {
  it('matches the word being typed, not the whole value', () => {
    expect(fragmentOf('Inter, sa')).toBe('sa');
    expect(matchSuggestions(index.fontFamily, 'Inter, sa').map(s => s.insert)).toEqual(['sans-serif']);
  });

  it('shows nothing until something is typed, or when the word is already complete', () => {
    expect(matchSuggestions(index.fontStyle, '')).toEqual([]);
    expect(matchSuggestions(index.fontStyle, 'italic')).toEqual([]);
  });

  it('finds a token by --name typed without var(', () => {
    expect(matchSuggestions(index.color, '--sha').map(s => s.insert)).toEqual(['var(--shadow-color)']);
  });
});

describe('applySuggestion', () => {
  it('replaces only the word being typed', () => {
    expect(applySuggestion('Inter, sa', { insert: 'sans-serif' })).toBe('Inter, sans-serif');
  });

  it('does not double up var( when typed inside one', () => {
    expect(applySuggestion('0 1px var(--sh', { insert: 'var(--shadow-color)' })).toBe('0 1px var(--shadow-color)');
  });
});

describe('suggestKindForToken', () => {
  it('picks the vocabulary by type, none for untyped or text content', () => {
    expect(suggestKindForToken({ dtcgType: 'fontWeight' })).toBe('fontWeight');
    expect(suggestKindForToken({ dtcgType: 'string' })).toBeNull();
    expect(suggestKindForToken({ dtcgType: undefined })).toBeNull();
  });
});

describe('matchPaths', () => {
  const all = ['tokens/primitives.css', 'tokens/semantic.css', 'theme/dark.css'].map(insert => ({ insert }));
  const names = (text: string) => matchPaths(all, text).map(s => s.insert);

  it('matches the whole path typed, not just its last word', () => {
    expect(names('tokens/se')).toEqual(['tokens/semantic.css']);
  });
  it('puts a file name that starts with the text before one that only contains it', () => {
    expect(names('s')[0]).toBe('tokens/semantic.css');
    expect(names('s')).toContain('tokens/primitives.css');
  });
  it('offers the others once a whole file is in the field', () => {
    expect(names('tokens/semantic.css')).toEqual(['tokens/primitives.css', 'theme/dark.css']);
  });
});
