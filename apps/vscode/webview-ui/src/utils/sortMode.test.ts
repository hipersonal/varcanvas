import { describe, it, expect } from 'vitest';
import { nextSortMode, SORT_MODE_CYCLE, DEFAULT_SORT_MODE } from '../types';

describe('nextSortMode (VAR-127 Ctrl/Cmd-click cycle)', () => {
  it('cycles Workbench → Category → Explicit → Alphanumeric → Workbench', () => {
    expect(nextSortMode('workbench')).toBe('category');
    expect(nextSortMode('category')).toBe('explicit');
    expect(nextSortMode('explicit')).toBe('alpha');
    expect(nextSortMode('alpha')).toBe('workbench');
  });

  it('returns to where it started after one full cycle', () => {
    let mode = DEFAULT_SORT_MODE;
    for (let i = 0; i < SORT_MODE_CYCLE.length; i++) { mode = nextSortMode(mode); }
    expect(mode).toBe(DEFAULT_SORT_MODE);
  });

  it('covers every criterion exactly once per cycle', () => {
    const seen = new Set<string>();
    let mode = DEFAULT_SORT_MODE;
    for (let i = 0; i < SORT_MODE_CYCLE.length; i++) { seen.add(mode); mode = nextSortMode(mode); }
    expect(seen).toEqual(new Set(SORT_MODE_CYCLE));
  });

  it('defaults a column with no stored criterion to source order', () => {
    expect(DEFAULT_SORT_MODE).toBe('explicit');
  });
});
