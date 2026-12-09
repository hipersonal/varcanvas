import { describe, it, expect } from 'vitest';
import {
  converterFields, foldStateFields, mergeSidecar, normaliseIdList, normaliseConverters, normaliseDismissed, normaliseSidebarFilesHeight,
  SIDEBAR_FILES_MIN, splitSidecar,
} from '../src/lib/sidecar';

describe('splitSidecar / mergeSidecar', () => {
  const file = {
    tierOverrides: { '--a': 1 }, collections: [], activeTheme: 'dark',
    futureFeature: { x: 1 }, anotherNewKey: [1, 2],
  };

  it('keeps keys this build does not know, so saving does not wipe them', () => {
    const { known, extra } = splitSidecar(file);
    expect(Object.keys(extra).sort()).toEqual(['anotherNewKey', 'futureFeature']);
    const written = JSON.parse(mergeSidecar({ ...known, activeTheme: 'light' }, extra));
    expect(written.futureFeature).toEqual({ x: 1 });
    expect(written.activeTheme).toBe('light');
  });

  it('lets this build\'s own value win over a carried-through one', () => {
    const written = JSON.parse(mergeSidecar({ activeTheme: 'a' }, { activeTheme: 'stale' }));
    expect(written.activeTheme).toBe('a');
  });

  it('survives a sidecar that is not an object', () => {
    for (const bad of [null, [], 'x', 3]) {
      expect(splitSidecar(bad)).toEqual({ known: {}, extra: {} });
    }
  });

  it('owns the columns key, so a save does not carry a stale copy through', () => {
    const { known, extra } = splitSidecar({ columns: [{ id: 'a' }], other: 1 });
    expect(Object.keys(known)).toEqual(['columns']);
    expect(Object.keys(extra)).toEqual(['other']);
    const written = JSON.parse(mergeSidecar({ columns: [{ id: 'b' }] }, extra));
    expect(written.columns).toEqual([{ id: 'b' }]);
  });

  it('reads a legacy file with no converter keys', () => {
    const { known } = splitSidecar({ tierOverrides: {}, typeOverrides: {}, collections: [] });
    expect(normaliseConverters(known.converters)).toEqual([]);
    expect(normaliseDismissed(known.dismissedConverters)).toEqual([]);
  });
});

describe('normaliseConverters', () => {
  const good = {
    id: 'rev:--a|dark', kind: 'setReversal',
    source: { prefix: '--brand' }, target: { prefix: '--a', scope: '[data-theme="dark"]', theme: 'dark' },
    params: { mode: 'steps' }, origin: 'user', live: false, paused: true, sync: 'abc',
  };

  it('reads a well-formed record', () => {
    expect(normaliseConverters([good])).toEqual([{
      id: 'rev:--a|dark', kind: 'setReversal',
      source: { prefix: '--brand' }, target: { prefix: '--a', scope: '[data-theme="dark"]', theme: 'dark' },
      params: { mode: 'steps' }, origin: 'user', live: false, paused: true, sync: 'abc',
    }]);
  });

  it('defaults a sparse record: detected, live, not paused', () => {
    const [c] = normaliseConverters([{ id: 'x', kind: 'setReversal', source: { prefix: '--a' }, target: { prefix: '--b' } }]);
    expect(c).toMatchObject({ origin: 'detected', live: true, params: { mode: 'steps' } });
    expect(c.paused).toBeUndefined();
  });

  it('drops anything malformed instead of trusting it', () => {
    const out = normaliseConverters([
      null, 'x', {},
      { ...good, kind: 'colourSpace' },
      { ...good, id: 7 },
      { ...good, source: { prefix: '' } },
      { ...good, target: 'nope' },
      good,
    ]);
    expect(out).toHaveLength(1);
  });

  it('drops a duplicate id', () => {
    expect(normaliseConverters([good, { ...good }])).toHaveLength(1);
  });

  it('is empty for anything that is not a list', () => {
    expect(normaliseConverters(undefined)).toEqual([]);
    expect(normaliseConverters({ a: 1 })).toEqual([]);
  });
});

describe('converterFields', () => {
  it('leaves empty lists out of the file', () => {
    expect(converterFields({ converters: [], dismissed: [] })).toEqual({});
    expect(converterFields({ converters: [], dismissed: ['rev:--a|'] })).toEqual({ dismissedConverters: ['rev:--a|'] });
  });

  it('round-trips through normalise', () => {
    const c = normaliseConverters([{ id: 'i', kind: 'setReversal', source: { prefix: '--a' }, target: { prefix: '--b' }, sync: 's' }]);
    const fields = converterFields({ converters: c, dismissed: [] });
    expect(normaliseConverters(JSON.parse(JSON.stringify(fields)).converters)).toEqual(c);
  });
});

describe('sidebarFilesHeight', () => {
  it('is a key this build owns, so a save does not carry a stale copy through', () => {
    const { known, extra } = splitSidecar({ sidebarFilesHeight: 120, other: 1 });
    expect(Object.keys(known)).toEqual(['sidebarFilesHeight']);
    expect(extra).toEqual({ other: 1 });
  });

  it('rounds a dragged height and keeps it above the floor', () => {
    expect(normaliseSidebarFilesHeight(187.4)).toBe(187);
    expect(normaliseSidebarFilesHeight(5)).toBe(SIDEBAR_FILES_MIN);
  });

  it('drops anything that is not a positive number', () => {
    for (const bad of [undefined, null, '120', NaN, Infinity, 0, -40, {}]) {
      expect(normaliseSidebarFilesHeight(bad)).toBeUndefined();
    }
  });
});

describe('fold state (VAR-200)', () => {
  it('keeps the expanded sets and folded effect cards as known keys', () => {
    const { known, extra } = splitSidecar({ expandedCollections: ['set-a'], collapsedComposites: ['--shadow-md'] });
    expect(Object.keys(known).sort()).toEqual(['collapsedComposites', 'expandedCollections']);
    expect(extra).toEqual({});
  });

  it('drops ids that are not non-empty strings, and repeats', () => {
    expect(normaliseIdList(['a', 'a', '', 3, null, 'b'])).toEqual(['a', 'b']);
    for (const bad of [undefined, null, 'a', {}, 4]) { expect(normaliseIdList(bad)).toEqual([]); }
  });

  it('leaves empty lists out of the file', () => {
    expect(foldStateFields({ expanded: [], collapsed: [] })).toEqual({});
    expect(foldStateFields({ expanded: ['a'], collapsed: [] })).toEqual({ expandedCollections: ['a'] });
    expect(foldStateFields({ expanded: ['a'], collapsed: ['b'] })).toEqual({
      expandedCollections: ['a'], collapsedComposites: ['b'],
    });
  });
});

describe('active variants (VAR-202)', () => {
  it('keeps the selected variants as a known key', () => {
    const { known, extra } = splitSidecar({ activeVariants: ['theme:dark', 'media:(min-width: 768px)'] });
    expect(Object.keys(known)).toEqual(['activeVariants']);
    expect(extra).toEqual({});
  });

  it('reads the list the way the other id lists are read', () => {
    expect(normaliseIdList(['theme:dark', 'theme:dark', '', 7])).toEqual(['theme:dark']);
  });
});

describe('pinned tokens', () => {
  it('keeps the pins as a known key, read like the other id lists', () => {
    const { known, extra } = splitSidecar({ pinnedTokens: ['--a', '--b'] });
    expect(Object.keys(known)).toEqual(['pinnedTokens']);
    expect(extra).toEqual({});
    expect(normaliseIdList(['--a', '--a', '', 1])).toEqual(['--a']);
  });
});

describe('collapsedFileGroups (VAR-128)', () => {
  it('is a known key, written when there are groups folded and left out when there are none', () => {
    expect(Object.keys(splitSidecar({ collapsedFileGroups: ['c1|a.css'] }).known)).toEqual(['collapsedFileGroups']);
    expect(foldStateFields({ expanded: [], collapsed: [], groups: ['c1|a.css'] })).toEqual({ collapsedFileGroups: ['c1|a.css'] });
    expect(foldStateFields({ expanded: [], collapsed: [], groups: [] })).toEqual({});
  });
});
