// Source order — where each token sits in the files (VAR-191).
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parseCssText } from '../src/lib/cssParse';
import { readTokensViaSd } from '../src/lib/sdReader';
import { bySourcePosition, withSourcePositions } from '../src/lib/sourceOrder';
import type { TokenEntry, TokenGraph } from '../src/tokenParser';

const parse = async (files: Array<[string, string]>) => {
  const map = new Map<string, TokenEntry>();
  for (const [rel, text] of files) { await parseCssText(text, rel, map); }
  return map;
};

describe('declIndex — CSS', () => {
  it('numbers the custom properties of a file in the order the file declares them', async () => {
    const map = await parse([['a.css', ':root { --a: 1px; color: red; --b: 2px; }\n.x { --c: 3px; }']]);
    expect(['--a', '--b', '--c'].map(n => map.get(n)!.declIndex)).toEqual([0, 1, 2]);
  });

  it('restarts the count for each file', async () => {
    const map = await parse([['a.css', ':root { --a: 1px; --b: 2px; }'], ['b.css', ':root { --c: 3px; }']]);
    expect(map.get('--c')!.declIndex).toBe(0);
  });

  it('gives a token declared twice in one file its first declaration', async () => {
    const map = await parse([['a.css', ':root { --a: 1px; --b: 2px; --a: 9px; }']]);
    expect(map.get('--a')!.declIndex).toBe(0);
    expect(map.get('--b')!.declIndex).toBe(1);
  });

  it('takes the position of the base declaration when a later file replaces a themed one', async () => {
    const map = await parse([
      ['dark.css', '[data-theme="dark"] { --x: black; }'],
      ['base.css', ':root { --pad: 1px; --y: 2px; --x: white; }'],
    ]);
    const x = map.get('--x')!;
    expect(x.file).toBe('base.css');
    expect(x.declIndex).toBe(2);
  });

  it('is unaffected by an empty file', async () => {
    const map = await parse([['empty.css', ''], ['a.css', ':root { --a: 1px; }']]);
    expect(map.get('--a')!.declIndex).toBe(0);
  });
});

describe('declIndex — JSON', () => {
  it('follows document order within each file, even when files share a group', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'varcanvas-declindex-'));
    try {
      // Both files write into `color`. Style Dictionary merges them into one tree, so a
      // token read back from `a.json` is not next to the others from `a.json`.
      fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({
        color: { zed: { $type: 'color', $value: '#000000' }, mid: { $type: 'color', $value: '#111111' } },
      }, null, 2));
      fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({
        color: { beta: { $type: 'color', $value: '#222222' }, alpha: { $type: 'color', $value: '#333333' } },
      }, null, 2));
      const r = await readTokensViaSd(
        [{ id: 'light', source: [path.join(dir, '*.json')], include: [] }],
        { workspaceRoot: dir },
      );
      const idx = (n: string) => r.tokens.find(t => t.name === n)!.declIndex;
      expect([idx('--color-zed'), idx('--color-mid')]).toEqual([0, 1]);
      expect([idx('--color-beta'), idx('--color-alpha')]).toEqual([0, 1]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('withSourcePositions', () => {
  const tok = (name: string, file: string): TokenEntry => ({ name, rawValue: '', refs: [], file, level: 0 });
  const graph = (over: Partial<TokenGraph>): TokenGraph =>
    ({ tokens: [], files: [], collections: [], ...over }) as unknown as TokenGraph;

  it('stamps each token with the load-order position of its file', () => {
    const g = withSourcePositions(graph({
      tokens: [tok('--a', 'z.css'), tok('--b', 'a.css')],
      files: ['a.css', 'z.css'], fileOrder: ['a.css', 'z.css'],
    }));
    expect(g.tokens.map(t => t.fileIndex)).toEqual([1, 0]);
  });

  it('follows a changed file order', () => {
    const tokens = [tok('--a', 'a.css'), tok('--b', 'b.css')];
    const first   = withSourcePositions(graph({ tokens, fileOrder: ['a.css', 'b.css'] }));
    const swapped = withSourcePositions(graph({ tokens, fileOrder: ['b.css', 'a.css'] }));
    expect(first.tokens.map(t => t.fileIndex)).toEqual([0, 1]);
    expect(swapped.tokens.map(t => t.fileIndex)).toEqual([1, 0]);
  });

  it('puts a file the order does not list after the ones it does', () => {
    const g = withSourcePositions(graph({ tokens: [tok('--a', 'new.css')], fileOrder: ['a.css', 'b.css'] }));
    expect(g.tokens[0].fileIndex).toBe(2);
  });

  it('leaves the graph alone when there is no order to apply', () => {
    const g = graph({ tokens: [tok('--a', 'a.css')] });
    expect(withSourcePositions(g)).toBe(g);
  });
});

describe('bySourcePosition', () => {
  it('orders by file, then by declaration', () => {
    const items = [{ fileIndex: 1, declIndex: 0 }, { fileIndex: 0, declIndex: 2 }, { fileIndex: 0, declIndex: 1 }];
    expect([...items].sort(bySourcePosition)).toEqual([
      { fileIndex: 0, declIndex: 1 }, { fileIndex: 0, declIndex: 2 }, { fileIndex: 1, declIndex: 0 },
    ]);
  });
});

describe('withSourcePositions — the members of a set', () => {
  it('stamps them too, so a set can be placed in its file', () => {
    const tok = (name: string, file: string) => ({ name, rawValue: '1', refs: [], file, level: 0 }) as never;
    const graph = {
      tokens: [tok('--a', 'a.css')], files: ['a.css', 'b.css'], fileOrder: ['a.css', 'b.css'], tiers: {}, tflowCollections: [],
      collections: [{ id: '--s', prefix: '--s', label: 's', tokens: [tok('--s-1', 'b.css')], type: 'color', level: 0, file: 'b.css' }],
    } as never;
    const out = withSourcePositions(graph) as { collections: Array<{ tokens: Array<{ fileIndex?: number }> }> };
    expect(out.collections[0].tokens[0].fileIndex).toBe(1);
  });
});
