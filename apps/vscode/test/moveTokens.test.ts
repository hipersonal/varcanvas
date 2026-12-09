// Moving tokens by dropping them (VAR-170): the pure planner.
import { describe, it, expect } from 'vitest';
import { planMove, type MovingToken } from '../src/lib/moveTokens';
import { placeDecls, scanDecls, takeDecls } from '../src/lib/writeback';

const A = `:root {
  --a-1: 1px;
  --a-2: 2px; /* two */
  --a-3: 3px;
}
`;
const B = `/* colours */
:root {
  --b-1: #111;
  --b-2: #222;
}

[data-theme="dark"] {
  --b-1: #eee;
}
`;
const texts = () => new Map([['a.css', A], ['b.css', B]]);
const tok = (name: string, file: string, scope = ':root'): MovingToken => ({ name, file, scope });
const names = (text: string, scope = ':root') => scanDecls(text).filter(d => d.scope === scope).map(d => d.name);

describe('takeDecls / placeDecls — cut and paste on the lines', () => {
  it('cuts a declaration with its own lines, including a trailing comment', () => {
    const { text, taken } = takeDecls(A, [{ name: '--a-2', scope: ':root' }]);
    expect(taken[0].lines).toEqual(['  --a-2: 2px; /* two */']);
    expect(names(text)).toEqual(['--a-1', '--a-3']);
  });

  it('keeps a multi-line value whole', () => {
    const css = ':root {\n  --f: 1px\n    solid\n    red;\n  --g: 2px;\n}\n';
    const { text, taken } = takeDecls(css, [{ name: '--f', scope: ':root' }]);
    expect(taken[0].lines).toHaveLength(3);
    expect(text).toBe(':root {\n  --g: 2px;\n}\n');
    expect(placeDecls(text, taken, { scope: ':root', after: '--g' })).toBe(':root {\n  --g: 2px;\n  --f: 1px\n    solid\n    red;\n}\n');
  });

  it('pastes after a neighbour, before one, or at the end, in the neighbour\'s indentation', () => {
    const { taken } = takeDecls(A, [{ name: '--a-2', scope: ':root' }]);
    const target = '\t:root {\n\t\t--x: 1;\n\t\t--y: 2;\n\t}\n';
    expect(names(placeDecls(target, taken, { scope: ':root', after: '--x' })!)).toEqual(['--x', '--a-2', '--y']);
    expect(names(placeDecls(target, taken, { scope: ':root', before: '--x' })!)).toEqual(['--a-2', '--x', '--y']);
    expect(names(placeDecls(target, taken, { scope: ':root' })!)).toEqual(['--x', '--y', '--a-2']);
    expect(placeDecls(target, taken, { scope: ':root', after: '--x' })).toContain('\t\t--a-2: 2px; /* two */');
  });

  it('makes a plain block when the file has none, and refuses a nested scope it cannot make', () => {
    const { taken } = takeDecls(A, [{ name: '--a-1', scope: ':root' }]);
    expect(placeDecls('', taken, { scope: ':root' })).toBe(':root {\n  --a-1: 1px;\n}\n');
    expect(placeDecls('', taken, { scope: '@layer base :root' })).toBeNull();
  });
});

describe('planMove — within one file', () => {
  it('moves a token after a neighbour, shifting the lines between as a cut and paste does', () => {
    const r = planMove(texts(), [tok('--a-1', 'a.css')], { file: 'a.css', after: '--a-3' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('a.css')!)).toEqual(['--a-2', '--a-3', '--a-1']);
    expect(r.crossFile).toBe(false);
  });

  it('moves before a neighbour, and a block of tokens together', () => {
    const r = planMove(texts(), [tok('--a-2', 'a.css'), tok('--a-3', 'a.css')], { file: 'a.css', before: '--a-1' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('a.css')!)).toEqual(['--a-2', '--a-3', '--a-1']);
  });

  it('keeps a themed block in step with the base one', () => {
    const r = planMove(texts(), [tok('--b-2', 'b.css')], { file: 'b.css', before: '--b-1' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('b.css')!)).toEqual(['--b-2', '--b-1']);
  });

  it('writes nothing when the drop is where the token already is', () => {
    expect(planMove(texts(), [tok('--a-2', 'a.css')], { file: 'a.css', after: '--a-1' })).toEqual({ status: 'noop' });
    expect(planMove(texts(), [tok('--a-3', 'a.css')], { file: 'a.css' })).toEqual({ status: 'noop' });
  });

  it('refuses a token that is not declared where the canvas said', () => {
    expect(planMove(texts(), [tok('--nope', 'a.css')], { file: 'a.css', after: '--a-1' })).toEqual({ status: 'refused', reason: 'missing' });
    expect(planMove(new Map(), [tok('--a-1', 'a.css')], { file: 'a.css' })).toEqual({ status: 'refused', reason: 'missing' });
  });
});

describe('planMove — between files', () => {
  it('cuts from the source and pastes at the address, verbatim, in one result', () => {
    const r = planMove(texts(), [tok('--a-2', 'a.css')], { file: 'b.css', after: '--b-1' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(r.crossFile).toBe(true);
    expect(names(r.texts.get('a.css')!)).toEqual(['--a-1', '--a-3']);
    expect(names(r.texts.get('b.css')!)).toEqual(['--b-1', '--a-2', '--b-2']);
    expect(r.texts.get('b.css')).toContain('  --a-2: 2px; /* two */');
    // The themed block of the target is not touched.
    expect(names(r.texts.get('b.css')!, '[data-theme="dark"]')).toEqual(['--b-1']);
  });

  it('lands a block of tokens contiguously, in the order given', () => {
    const r = planMove(texts(), [tok('--a-3', 'a.css'), tok('--a-1', 'a.css')], { file: 'b.css', before: '--b-1' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('b.css')!)).toEqual(['--a-3', '--a-1', '--b-1', '--b-2']);
  });

  it('takes tokens from several files into one', () => {
    const c = ':root {\n  --c-1: 9;\n}\n';
    const all = new Map([...texts(), ['c.css', c]]);
    const r = planMove(all, [tok('--a-1', 'a.css'), tok('--c-1', 'c.css')], { file: 'b.css' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('b.css')!)).toEqual(['--b-1', '--b-2', '--a-1', '--c-1']);
    expect(names(r.texts.get('c.css')!)).toEqual([]);
  });

  it('moves the base declaration only, leaving a themed one where it is', () => {
    const r = planMove(texts(), [tok('--b-1', 'b.css')], { file: 'a.css', after: '--a-3' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('a.css')!)).toEqual(['--a-1', '--a-2', '--a-3', '--b-1']);
    expect(names(r.texts.get('b.css')!, '[data-theme="dark"]')).toEqual(['--b-1']);
  });

  it('ignores a neighbour that is itself moving', () => {
    const r = planMove(texts(), [tok('--a-1', 'a.css')], { file: 'b.css', after: '--a-1', before: '--b-2' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(names(r.texts.get('b.css')!)).toEqual(['--b-1', '--a-1', '--b-2']);
  });

  it('refuses a drop that would change which theme a value belongs to', () => {
    const r = planMove(texts(), [tok('--b-1', 'b.css', '[data-theme="dark"]')], { file: 'a.css', after: '--a-1' });
    expect(r).toEqual({ status: 'refused', reason: 'scope' });
  });

  it('refuses when a token has gone from its file', () => {
    expect(planMove(texts(), [tok('--gone', 'a.css')], { file: 'b.css' })).toEqual({ status: 'refused', reason: 'missing' });
  });
});

// ── JSON ─────────────────────────────────────────────────────────────────────

import { planJsonMove } from '../src/lib/moveTokens';
import { parse as parseJsonc } from 'jsonc-parser';

const J1 = `{
  "size": {
    "a": { "$type": "dimension", "$value": "1px" },
    "b": {
      "$type": "dimension",
      "$value": "2px",
      "$description": "two"
    },
    "c": { "$type": "dimension", "$value": "{size.a}" }
  }
}
`;
const J2 = `{
  "size": {
    "x": { "$type": "dimension", "$value": "9px" },
    "y": { "$type": "dimension", "$value": "8px" }
  },
  "color": { "k": { "$type": "color", "$value": "#000" } }
}
`;
const jtexts = () => new Map([['one.json', J1], ['two.json', J2]]);
const jt = (key: string, file: string, group = 'size') => ({ name: `--${group}-${key}`, file, path: [group, key] });
const keys = (text: string, group = 'size') => Object.keys(parseJsonc(text)[group]);

describe('planJsonMove', () => {
  it('moves a token within its group, text as written, and keeps the file valid', () => {
    const r = planJsonMove(jtexts(), [jt('a', 'one.json')], { file: 'one.json', after: jt('c', 'one.json') });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(keys(r.texts.get('one.json')!)).toEqual(['b', 'c', 'a']);
    expect(r.texts.get('one.json')).toContain('"a": { "$type": "dimension", "$value": "1px" }');
  });

  it('moves before a neighbour', () => {
    const r = planJsonMove(jtexts(), [jt('c', 'one.json')], { file: 'one.json', before: jt('a', 'one.json') });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(keys(r.texts.get('one.json')!)).toEqual(['c', 'a', 'b']);
  });

  it('moves a multi-line token to another file whole, description included, re-indented', () => {
    const r = planJsonMove(jtexts(), [jt('b', 'one.json')], { file: 'two.json', after: jt('x', 'two.json') });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(r.crossFile).toBe(true);
    expect(keys(r.texts.get('one.json')!)).toEqual(['a', 'c']);
    expect(keys(r.texts.get('two.json')!)).toEqual(['x', 'b', 'y']);
    expect(parseJsonc(r.texts.get('two.json')!).size.b).toEqual({ $type: 'dimension', $value: '2px', $description: 'two' });
  });

  it('keeps an alias as it is: the path, and so the name, does not change', () => {
    const r = planJsonMove(jtexts(), [jt('c', 'one.json')], { file: 'two.json' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(parseJsonc(r.texts.get('two.json')!).size.c.$value).toBe('{size.a}');
  });

  it('puts a token at the end of its group when the neighbour is in another group', () => {
    const r = planJsonMove(jtexts(), [jt('a', 'one.json')], { file: 'two.json', after: { name: '--color-k', path: ['color', 'k'] } });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(keys(r.texts.get('two.json')!)).toEqual(['x', 'y', 'a']);
  });

  it('makes the group when the target file has none', () => {
    const empty = new Map([...jtexts(), ['three.json', '{}\n']]);
    const r = planJsonMove(empty, [jt('a', 'one.json')], { file: 'three.json' });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(parseJsonc(r.texts.get('three.json')!)).toEqual({ size: { a: { $type: 'dimension', $value: '1px' } } });
  });

  it('lands a block together, in the order given', () => {
    const r = planJsonMove(jtexts(), [jt('c', 'one.json'), jt('a', 'one.json')], { file: 'two.json', before: jt('x', 'two.json') });
    if (r.status !== 'applied') { throw new Error(r.status); }
    expect(keys(r.texts.get('two.json')!)).toEqual(['c', 'a', 'x', 'y']);
  });

  it('refuses tokens from different groups, which a move would rename', () => {
    const r = planJsonMove(jtexts(), [jt('a', 'one.json'), { name: '--color-k', file: 'two.json', path: ['color', 'k'] }], { file: 'one.json' });
    expect(r).toEqual({ status: 'refused', reason: 'scope' });
  });

  it('writes nothing when the drop is where the token already is, and refuses a missing one', () => {
    expect(planJsonMove(jtexts(), [jt('b', 'one.json')], { file: 'one.json', after: jt('a', 'one.json') })).toEqual({ status: 'noop' });
    expect(planJsonMove(jtexts(), [jt('zzz', 'one.json')], { file: 'one.json' })).toEqual({ status: 'refused', reason: 'missing' });
  });
});

import { loadedAfterDependents } from '../src/lib/moveTokens';

describe('loadedAfterDependents', () => {
  const order = ['globals.css', 'semantic.css', 'components.css'];
  const tokens = [
    { name: '--g', file: 'globals.css', refs: [] },
    { name: '--s', file: 'semantic.css', refs: ['--g'] },
  ];

  it('names a moved token that now loads after something that uses it', () => {
    expect(loadedAfterDependents([{ name: '--g', file: 'globals.css' }], 'components.css', tokens, order)).toEqual(['--g']);
  });

  it('is quiet when the target loads before its users, or the user moves with it', () => {
    expect(loadedAfterDependents([{ name: '--g', file: 'semantic.css' }], 'globals.css', tokens, order)).toEqual([]);
    expect(loadedAfterDependents([{ name: '--g', file: 'globals.css' }, { name: '--s', file: 'semantic.css' }], 'components.css', tokens, order)).toEqual([]);
  });

  it('is quiet within one file, and for a token nothing uses', () => {
    expect(loadedAfterDependents([{ name: '--g', file: 'globals.css' }], 'globals.css', tokens, order)).toEqual([]);
    expect(loadedAfterDependents([{ name: '--s', file: 'semantic.css' }], 'components.css', tokens, order)).toEqual([]);
  });

  it('does not warn when it was already after its user', () => {
    const late = [{ name: '--late', file: 'components.css', refs: [] }, { name: '--user', file: 'semantic.css', refs: ['--late'] }];
    expect(loadedAfterDependents([{ name: '--late', file: 'components.css' }], 'components.css', late, order)).toEqual([]);
  });
});
