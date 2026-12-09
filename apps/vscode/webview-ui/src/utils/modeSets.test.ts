import { describe, it, expect } from 'vitest';
import type { TokenEntry } from '../types';
import type { Variant } from '../../../src/lib/variants';
import { attachToModeSets, modeSetOf, withModeSets } from './modeSets';
import { buildEdges } from './buildEdges';
import { withVariantRows } from './variantView';

const VARIANTS: Variant[] = [
  { id: 'theme:light', axis: 'scheme', label: 'Light', isDefault: true },
  { id: 'theme:dark',  axis: 'scheme', label: 'Dark' },
  { id: 'theme:vibrant', axis: 'brand', label: 'Vibrant' },
  { id: 'media:(min-width: 768px)',  axis: 'media', label: '≥ 768px' },
  { id: 'media:(min-width: 1200px)', axis: 'media', label: '≥ 1200px' },
];

const token = (name: string, rawValue: string, otherDecls: TokenEntry['otherDecls'] = [], extra: Partial<TokenEntry> = {}): TokenEntry => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]),
  file: 'a.css', level: 0, type: 'color', selector: ':root', scopeKind: 'base', otherDecls, ...extra,
} as TokenEntry);

const dark = (rawValue: string) => ({ selector: '[data-theme="dark"]', file: 'a.css', rawValue, scopeKind: 'theme' as const, theme: 'dark' });
const at = (width: number, rawValue: string, theme?: string) => ({
  selector: theme ? `[data-theme="${theme}"]` : ':root', file: 'a.css', rawValue, scopeKind: 'conditional' as const,
  media: [`(min-width: ${width}px)`], ...(theme ? { theme } : {}),
});
const labels = (t: TokenEntry, selected: string[] = []) =>
  modeSetOf(t, VARIANTS, new Set(selected), 'light')?.members.map(m => [m.labels.join(' '), m.token.rawValue, m.disabled]);

describe('modeSetOf', () => {
  it('groups a token whose only variant is its dark value: light first, then dark', () => {
    const set = modeSetOf(token('--bg', '#fff', [dark('#000')]), VARIANTS, new Set(), 'light')!;
    expect(set.members.map(m => [m.labels, m.token.rawValue, m.disabled])).toEqual([[['Light'], '#fff', false], [['Dark'], '#000', false]]);
    expect(set.ownHandleId).toBe(set.members[0].handleId);
  });

  it('keeps the base row on for a token the filter shows for its base value', () => {
    const pad = token('--pad', 'var(--surface)', [at(768, 'var(--surface)')], { type: 'spacing', inheritedIn: true });
    expect(labels(pad, ['theme:dark'])).toEqual([['Default', 'var(--surface)', false], ['≥ 768px', 'var(--surface)', true]]);
  });

  it('draws one solid line from a folded set where its rows would draw a solid and a dotted one', () => {
    const bg = token('--bg', 'var(--white)', [dark('var(--black)')], { level: 1 });
    const panel = token('--panel', 'var(--bg)', [], { level: 2 });
    const tokens = withVariantRows(withModeSets([token('--white', '#fff'), token('--black', '#000'), bg, panel], VARIANTS, new Set(), 'light'), new Set(), 'light');
    const into = (expanded: Set<string>) => buildEdges(tokens, [], new Map(), () => {}, undefined, [], expanded, [], undefined, 'light')
      .filter(e => e.target === '--panel').map(e => !!e.data?.inherited);
    expect(into(new Set(['--bg']))).toEqual([false, true]);
    expect(into(new Set())).toEqual([false]);
  });

  it('leaves alone a token with one value', () => {
    expect(modeSetOf(token('--bg', '#fff'), VARIANTS, new Set(), 'light')).toBeUndefined();
    // A plain re-declaration of the base is the same variant, written twice.
    expect(modeSetOf(token('--bg', '#fff', [{ selector: ':root', file: 'b.css', rawValue: '#eee', scopeKind: 'base' }]), VARIANTS, new Set(), 'light')).toBeUndefined();
  });

  it('groups breakpoint overrides (@media), narrowest first, without repeating the theme they share', () => {
    expect(labels(token('--gap', '8px', [at(1200, '16px'), at(768, '12px')], { type: 'spacing' }))).toEqual([
      ['Default', '8px', false], ['≥ 768px', '12px', false], ['≥ 1200px', '16px', false],
    ]);
  });

  it('groups brand themes, and a mix of modes and breakpoints, by theme first', () => {
    expect(labels(token('--bg', '#fff', [{ ...dark('#f0f'), theme: 'vibrant' }]))).toEqual([['Light', '#fff', false], ['Vibrant', '#f0f', false]]);
    expect(labels(token('--bg', '#fff', [at(768, '#000', 'dark'), dark('#111'), at(768, '#eee')]))).toEqual([
      ['Light', '#fff', false], ['Light ≥ 768px', '#eee', false], ['Dark', '#111', false], ['Dark ≥ 768px', '#000', false],
    ]);
  });

  it('disables the variants a filter leaves out, and keeps them', () => {
    expect(labels(token('--bg', '#fff', [dark('#000')]), ['theme:dark'])!.map(([l, , d]) => [l, d])).toEqual([['Light', true], ['Dark', false]]);
    // A breakpoint filter keeps the override made at it.
    const gap = labels(token('--gap', '8px', [at(768, '12px')], { type: 'spacing' }), ['media:(min-width: 768px)']);
    expect(gap!.map(([l, , d]) => [l, d])).toEqual([['Default', true], ['≥ 768px', false]]);
  });

  it('keeps light first when the row stands for the dark value (the canvas is filtered to dark)', () => {
    const projected = token('--bg', '#000', [{ selector: ':root', file: 'a.css', rawValue: '#fff', scopeKind: 'base' }], { selector: '[data-theme="dark"]', scopeKind: 'theme', theme: 'dark' });
    const set = modeSetOf(projected, VARIANTS, new Set(['theme:dark']), 'light')!;
    expect(set.members.map(m => m.labels)).toEqual([['Light'], ['Dark']]);
    expect(set.ownHandleId).toBe(set.members[1].handleId);
  });
});

describe('a set\'s lines', () => {
  it('end at the member rows: light at light, dark at dark', () => {
    const tokens = withVariantRows(withModeSets([
      token('--blue', '#00f', [dark('#00a')]),
      token('--bg', 'var(--blue)', [dark('var(--blue)')], { level: 1 }),
    ], VARIANTS, new Set(), 'light'), new Set(), 'light');
    const ends = buildEdges(tokens, [], new Map(), () => {}).map(e => `${e.source}[${e.sourceHandle}] → ${e.target}{${e.targetHandle}}`).sort();
    expect(ends).toEqual([
      '--blue[--blue@dark|] → --bg{--bg@dark|}',
      '--blue[--blue@light|] → --bg{--bg@light|}',
    ]);
  });

  it('a line to a plain token leaves the set from the row the token stands for', () => {
    const tokens = withModeSets([token('--blue', '#00f', [dark('#00a')]), token('--fg', 'var(--blue)', [], { level: 1 })], VARIANTS, new Set(), 'light');
    const [e] = buildEdges(tokens, [], new Map(), () => {});
    expect([e.source, e.sourceHandle, e.target, e.targetHandle]).toEqual(['--blue', '--blue@light|', '--fg', 'target']);
  });

  it('end at the breakpoint rows: an override that refers on refers from its own row', () => {
    const tokens = withVariantRows(withModeSets([
      token('--s-2', '8px',  [], { type: 'spacing' }),
      token('--s-3', '12px', [], { type: 'spacing' }),
      token('--gap', 'var(--s-2)', [at(768, 'var(--s-3)')], { level: 1, type: 'spacing' }),
    ], VARIANTS, new Set(), 'light'), new Set(), 'light');
    const ends = buildEdges(tokens, [], new Map(), () => {}).map(e => `${e.source} → ${e.target}{${e.targetHandle}}`).sort();
    expect(ends).toEqual(['--s-2 → --gap{--gap@light|}', '--s-3 → --gap{--gap@light|(min-width: 768px)}']);
  });

  it('the left-out mode has no lines', () => {
    const tokens = withModeSets([
      token('--blue', '#00f', [dark('#00a')]),
      token('--bg', 'var(--blue)', [dark('var(--blue)')], { level: 1 }),
    ], VARIANTS, new Set(['theme:light']), 'light');
    const ends = buildEdges(tokens, [], new Map(), () => {}).map(e => e.targetHandle);
    expect(ends).toEqual(['--bg@light|']);
  });

  it('leaves the lines of ungrouped cards as they are', () => {
    const edges = [{ source: '--a', target: '--b', sourceHandle: 'source', targetHandle: 'target' }];
    expect(attachToModeSets(edges, [token('--a', '#fff')])).toBe(edges);
  });
});
