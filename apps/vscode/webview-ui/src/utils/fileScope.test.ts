import { describe, it, expect } from 'vitest';
import {
  addToParseSet, removeFromParseSet, fileTier, hasScope, sameScope, sortByFolderThenName,
  EMPTY_SCOPE, type FileDraft,
} from './fileScope';
import { displayPath } from './filePath';
import type { TokenEntry } from '../types';

const draft = (files: string[], scope = EMPTY_SCOPE): FileDraft => ({ files, scope });
const token = (file: string, level: number): TokenEntry =>
  ({ name: `--t-${Math.random()}`, rawValue: '', refs: [], file, level });

describe('removeFromParseSet', () => {
  it('excludes an auto-detected file so the next scan does not find it again', () => {
    const out = removeFromParseSet(draft(['a.css', 'b.css']), ['a.css']);
    expect(out.files).toEqual(['b.css']);
    expect(out.scope).toEqual({ excluded: ['a.css'], extra: [] });
  });

  it('simply forgets a manually added file', () => {
    const out = removeFromParseSet(draft(['a.css', 'x.css'], { excluded: [], extra: ['x.css'] }), ['x.css']);
    expect(out.files).toEqual(['a.css']);
    expect(out.scope).toEqual({ excluded: [], extra: [] });
  });

  it('handles a mixed selection and never lists a file as excluded twice', () => {
    const start = draft(['a.css', 'x.css', 'b.css'], { excluded: ['b.css'], extra: ['x.css'] });
    const out = removeFromParseSet(start, ['a.css', 'x.css', 'b.css']);
    expect(out.files).toEqual([]);
    expect(out.scope.excluded.sort()).toEqual(['a.css', 'b.css']);
    expect(out.scope.extra).toEqual([]);
  });

  it('does not mutate its input', () => {
    const start = draft(['a.css']);
    removeFromParseSet(start, ['a.css']);
    expect(start).toEqual(draft(['a.css']));
  });
});

describe('addToParseSet', () => {
  it('records a new file as a manual addition', () => {
    const out = addToParseSet(draft(['a.css']), ['gen/b.css']);
    expect(out.files).toEqual(['a.css', 'gen/b.css']);
    expect(out.scope.extra).toEqual(['gen/b.css']);
  });

  it('re-includes an excluded file instead of adding it as an extra', () => {
    const out = addToParseSet(draft([], { excluded: ['a.css'], extra: [] }), ['a.css']);
    expect(out.files).toEqual(['a.css']);
    expect(out.scope).toEqual({ excluded: [], extra: [] });
  });

  it('is a no-op for a file already in the parse set', () => {
    const start = draft(['a.css']);
    expect(addToParseSet(start, ['a.css'])).toEqual(start);
  });

  it('round-trips with removeFromParseSet', () => {
    const start = draft(['a.css', 'b.css']);
    const back = addToParseSet(removeFromParseSet(start, ['a.css']), ['a.css']);
    expect(sameScope(back.scope, EMPTY_SCOPE)).toBe(true);
    expect([...back.files].sort()).toEqual(['a.css', 'b.css']);
  });
});

describe('sameScope / hasScope', () => {
  it('ignores ordering', () => {
    expect(sameScope({ excluded: ['a', 'b'], extra: [] }, { excluded: ['b', 'a'], extra: [] })).toBe(true);
    expect(sameScope({ excluded: ['a'], extra: [] }, { excluded: [], extra: ['a'] })).toBe(false);
  });

  it('reports whether anything is corrected', () => {
    expect(hasScope(undefined)).toBe(false);
    expect(hasScope(EMPTY_SCOPE)).toBe(false);
    expect(hasScope({ excluded: ['a'], extra: [] })).toBe(true);
  });
});

describe('fileTier', () => {
  it('names the tier a file sits in', () => {
    expect(fileTier('p.css', [token('p.css', 0)])).toBe('primitives');
    expect(fileTier('s.css', [token('s.css', 1)])).toBe('semantics');
    expect(fileTier('c.css', [token('c.css', 2), token('c.css', 3)])).toBe('components');
  });

  it('calls a file that spans tiers mixed', () => {
    expect(fileTier('m.css', [token('m.css', 0), token('m.css', 2)])).toBe('mixed');
  });

  it('ignores other files, and reports files with no tokens as empty', () => {
    expect(fileTier('x.css', [token('other.css', 0)])).toBe('empty');
    expect(fileTier('x.css', [])).toBe('empty');
  });
});

describe('sortByFolderThenName', () => {
  it('lists by folder, then file name, like a file explorer', () => {
    const out = sortByFolderThenName(['ui/b.css', 'tokens/z.css', 'tokens/a.css', 'root.css']);
    expect(out).toEqual(['root.css', 'tokens/a.css', 'tokens/z.css', 'ui/b.css']);
  });
});

describe('displayPath (shared with the sidebar)', () => {
  it('shows name, short path, or full path', () => {
    expect(displayPath('a/tokens/x.css', 'none')).toBe('x.css');
    expect(displayPath('a/tokens/x.css', 'short')).toBe('../tokens/x.css');
    expect(displayPath('a/tokens/x.css', 'long')).toBe('a/tokens/x.css');
    expect(displayPath('x.css', 'short')).toBe('x.css');
  });
});
