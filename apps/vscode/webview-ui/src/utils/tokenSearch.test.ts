import { describe, expect, it } from 'vitest';
import { commitChips, popChip, removeChip, searchTerms, setMatches, tokenMatches } from './tokenSearch';

describe('commitChips', () => {
  it('leaves text with no comma alone: typing does not filter', () => {
    expect(commitChips(['a'], 'blu')).toEqual({ chips: ['a'], text: 'blu' });
  });

  it('commits the text before a comma and keeps what follows live', () => {
    expect(commitChips([], 'blue,red')).toEqual({ chips: ['blue'], text: 'red' });
    expect(commitChips([], 'blue, red,gr')).toEqual({ chips: ['blue', 'red'], text: 'gr' });
  });

  it('commits through a trailing comma, which is how Enter and leaving the field commit', () => {
    expect(commitChips(['a'], 'blue,')).toEqual({ chips: ['a', 'blue'], text: '' });
  });

  it('trims, drops empties and keeps each chip once', () => {
    expect(commitChips(['blue'], ' blue , ,red,red, ')).toEqual({ chips: ['blue', 'red'], text: '' });
  });
});

describe('chips', () => {
  it('removes one, and pops the last', () => {
    expect(removeChip(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(popChip(['a', 'b'])).toEqual(['a']);
    expect(popChip([])).toEqual([]);
  });

  it('are matched in lower case', () => { expect(searchTerms(['Blue', 'RED'])).toEqual(['blue', 'red']); });
});

describe('tokenMatches', () => {
  const t = { name: '--Color-Blue-500', rawValue: '#1683FF' };

  it('matches the name or the value, ignoring case', () => {
    expect(tokenMatches(t, ['blue'])).toBe(true);
    expect(tokenMatches(t, ['1683ff'])).toBe(true);
    expect(tokenMatches(t, ['green'])).toBe(false);
  });

  it('combines chips with OR', () => {
    expect(tokenMatches(t, ['green', '500'])).toBe(true);
    expect(tokenMatches(t, ['green', 'red'])).toBe(false);
  });

  it('matches everything when there are no chips', () => { expect(tokenMatches(t, [])).toBe(true); });
});

describe('setMatches', () => {
  const set = { label: 'color-blue', tokens: [{ name: '--color-blue-100', rawValue: '#dce8ff' }, { name: '--color-blue-900', rawValue: '#001f5c' }] };

  it('matches by label or by any member\'s name or value', () => {
    expect(setMatches(set, ['color'])).toBe(true);
    expect(setMatches(set, ['001f5c'])).toBe(true);
    expect(setMatches(set, ['-900'])).toBe(true);
    expect(setMatches(set, ['spacing'])).toBe(false);
  });

  it('matches everything when there are no chips', () => { expect(setMatches(set, [])).toBe(true); });
});
