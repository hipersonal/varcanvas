// File scope — the FilesManager's include/exclude layer over auto-detection.
import { describe, it, expect } from 'vitest';
import {
  applyFileScope, dropExcludedTokens, folderPath, isCompatibleFile, isWorkspaceRelative,
  normaliseScope, pickColumnTargetFile, withExtraSources, EMPTY_FILE_SCOPE,
} from '../src/lib/fileScope';
import type { SdBuild } from '../src/lib/sdConfigScan';

const build = (id: string, source: string[]): SdBuild => ({ id, source, include: [] });

describe('isCompatibleFile', () => {
  it('accepts the format the mode reads, case-insensitively', () => {
    expect(isCompatibleFile('a/b.css', 'css')).toBe(true);
    expect(isCompatibleFile('a/B.CSS', 'css')).toBe(true);
    expect(isCompatibleFile('a/b.tokens.json', 'json')).toBe(true);
  });

  it('rejects the other format and unparseable types', () => {
    expect(isCompatibleFile('a/b.json', 'css')).toBe(false);
    expect(isCompatibleFile('a/b.css', 'json')).toBe(false);
    expect(isCompatibleFile('a/b.scss', 'css')).toBe(false);
  });
});

describe('isWorkspaceRelative', () => {
  it('accepts plain relative paths', () => {
    expect(isWorkspaceRelative('tokens/colors.css')).toBe(true);
  });

  it('rejects absolute paths, parent escapes and empties', () => {
    expect(isWorkspaceRelative('/etc/passwd')).toBe(false);
    expect(isWorkspaceRelative('../outside.css')).toBe(false);
    expect(isWorkspaceRelative('a/../../outside.css')).toBe(false);
    expect(isWorkspaceRelative('')).toBe(false);
  });
});

describe('normaliseScope', () => {
  it('returns an empty scope for garbage', () => {
    expect(normaliseScope(undefined)).toEqual(EMPTY_FILE_SCOPE);
    expect(normaliseScope('nope')).toEqual(EMPTY_FILE_SCOPE);
    expect(normaliseScope({ excluded: 'x', extra: 3 })).toEqual(EMPTY_FILE_SCOPE);
  });

  it('keeps well-formed relative strings, de-duplicated', () => {
    const scope = normaliseScope({ excluded: ['a.css', 'a.css', 'b.css'], extra: ['c.css'] });
    expect(scope).toEqual({ excluded: ['a.css', 'b.css'], extra: ['c.css'] });
  });

  it('drops non-strings and paths that escape the workspace', () => {
    const scope = normaliseScope({ excluded: ['ok.css', 7, null, '../evil.css', '/abs.css'], extra: [] });
    expect(scope.excluded).toEqual(['ok.css']);
  });

  it('lets an extra win over a matching exclusion', () => {
    const scope = normaliseScope({ excluded: ['a.css', 'b.css'], extra: ['a.css'] });
    expect(scope).toEqual({ excluded: ['b.css'], extra: ['a.css'] });
  });
});

describe('applyFileScope', () => {
  const discovered = ['tokens/a.css', 'tokens/b.css', 'ui/c.css'];

  it('is the identity on an empty scope', () => {
    expect(applyFileScope(discovered, EMPTY_FILE_SCOPE, 'css')).toEqual(discovered);
  });

  it('removes excluded files', () => {
    const out = applyFileScope(discovered, { excluded: ['tokens/b.css'], extra: [] }, 'css');
    expect(out).toEqual(['tokens/a.css', 'ui/c.css']);
  });

  it('appends extras after the discovered files', () => {
    const out = applyFileScope(discovered, { excluded: [], extra: ['build/gen.css'] }, 'css');
    expect(out).toEqual([...discovered, 'build/gen.css']);
  });

  it('does not duplicate an extra that discovery already found', () => {
    const out = applyFileScope(discovered, { excluded: [], extra: ['tokens/a.css'] }, 'css');
    expect(out).toEqual(discovered);
  });

  it('ignores extras the mode cannot parse', () => {
    const out = applyFileScope(discovered, { excluded: [], extra: ['x.json', 'y.scss'] }, 'css');
    expect(out).toEqual(discovered);
  });

  it('keeps discovery order', () => {
    const out = applyFileScope(['z.css', 'a.css'], { excluded: [], extra: ['m.css'] }, 'css');
    expect(out).toEqual(['z.css', 'a.css', 'm.css']);
  });
});

describe('withExtraSources', () => {
  const root = '/ws';

  it('appends extras to the base build only, as absolute paths', () => {
    const builds = [build('light', ['/ws/tokens/**/*.json']), build('dark', ['/ws/themes/dark.json'])];
    const out = withExtraSources(builds, ['extra/one.json'], root);
    expect(out[0].source).toEqual(['/ws/tokens/**/*.json', '/ws/extra/one.json']);
    expect(out[1].source).toEqual(['/ws/themes/dark.json']);
  });

  it('does not mutate its input', () => {
    const builds = [build('light', ['/ws/a.json'])];
    withExtraSources(builds, ['b.json'], root);
    expect(builds[0].source).toEqual(['/ws/a.json']);
  });

  it('skips non-JSON extras and already-present sources', () => {
    const builds = [build('light', ['/ws/a.json'])];
    const out = withExtraSources(builds, ['a.json', 'styles.css'], root);
    expect(out[0].source).toEqual(['/ws/a.json']);
  });

  it('returns builds unchanged when there is nothing to add or nothing to add to', () => {
    const builds = [build('light', ['/ws/a.json'])];
    expect(withExtraSources(builds, [], root)).toEqual(builds);
    expect(withExtraSources([], ['a.json'], root)).toEqual([]);
  });
});

describe('dropExcludedTokens', () => {
  const tokens = [{ name: '--a', file: 'x.json' }, { name: '--b', file: 'y.json' }];

  it('removes tokens declared in excluded files', () => {
    expect(dropExcludedTokens(tokens, { excluded: ['x.json'], extra: [] })).toEqual([tokens[1]]);
  });

  it('keeps everything when nothing is excluded', () => {
    expect(dropExcludedTokens(tokens, EMPTY_FILE_SCOPE)).toEqual(tokens);
  });
});

describe('folderPath', () => {
  it('is slash-prefixed, matching the webview copy of this function', () => {
    expect(folderPath('design-system/tokens/primitives/color.json')).toBe('/design-system/tokens/primitives');
  });

  it('is "/" for a root-level file', () => {
    expect(folderPath('tokens.css')).toBe('/');
  });
});

describe('pickColumnTargetFile (VAR-126)', () => {
  const order = ['a.css', 'b.css', 'c.css', 'tokens/d.css'];
  const t = (file: string, level: number) => ({ file, level });

  it('uses the column\'s explicit target folder, picking its most-declared file', () => {
    const tokens = [t('tokens/d.css', 0), t('tokens/d.css', 0), t('a.css', 0)];
    expect(pickColumnTargetFile(tokens, 0, '/tokens', order)).toBe('tokens/d.css');
  });

  it('breaks a tie within the folder by cascade order — later file wins', () => {
    // Two root-level files, one token each; b.css sits later in fileOrder.
    const tokens = [t('a.css', 0), t('b.css', 0)];
    expect(pickColumnTargetFile(tokens, 0, '/', order)).toBe('b.css');
  });

  it('falls back to the column\'s own last token when no folder is set', () => {
    const tokens = [t('a.css', 1), t('c.css', 1), t('b.css', 0)];
    // c.css is later than a.css in `order`, and level 0's b.css is irrelevant.
    expect(pickColumnTargetFile(tokens, 1, undefined, order)).toBe('c.css');
  });

  it('does not let another column\'s tokens leak into the fallback', () => {
    const tokens = [t('c.css', 1), t('tokens/d.css', 0)];
    expect(pickColumnTargetFile(tokens, 0, undefined, order)).toBe('tokens/d.css');
  });

  it('falls through to the column fallback when the chosen folder currently holds nothing', () => {
    const tokens = [t('a.css', 2)];
    expect(pickColumnTargetFile(tokens, 2, '/tokens', order)).toBe('a.css');
  });

  it('returns undefined for an empty column with no folder set', () => {
    expect(pickColumnTargetFile([t('a.css', 0)], 3, undefined, order)).toBeUndefined();
  });

  it('treats a file absent from fileOrder as earliest, never winning a tie', () => {
    const tokens = [t('unknown.css', 0), t('a.css', 0)];
    expect(pickColumnTargetFile(tokens, 0, '/', order)).toBe('a.css');
  });
});
