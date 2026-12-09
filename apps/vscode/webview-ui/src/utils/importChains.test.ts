import { describe, it, expect } from 'vitest';
import { drawnImports, importChainEdges, IMPORT_HANDLE, type ChainGroup } from './importChains';

describe('drawnImports', () => {
  it('keeps an import between two files on the canvas as it is', () => {
    expect(drawnImports([{ from: 'a.css', to: 'b.css', layer: 'base' }], new Set(['a.css', 'b.css'])))
      .toEqual([{ from: 'a.css', to: 'b.css', via: [], layer: 'base' }]);
  });

  it('passes through a file with no group, and says which', () => {
    const imports = [
      { from: 'app.css',   to: 'index.css' },
      { from: 'index.css', to: 'colors.css' },
      { from: 'index.css', to: 'spacing.css' },
    ];
    expect(drawnImports(imports, new Set(['app.css', 'colors.css', 'spacing.css']))).toEqual([
      { from: 'app.css', to: 'colors.css',  via: ['index.css'] },
      { from: 'app.css', to: 'spacing.css', via: ['index.css'] },
    ]);
  });

  it('draws nothing for an import whose importer has no group', () => {
    expect(drawnImports([{ from: 'index.css', to: 'colors.css' }], new Set(['colors.css']))).toEqual([]);
  });

  it('draws each pair once, never a file to itself, and gets out of a cycle', () => {
    const imports = [
      { from: 'a.css', to: 'hub.css' }, { from: 'hub.css', to: 'a.css' },
      { from: 'hub.css', to: 'b.css' }, { from: 'a.css', to: 'b.css' },
    ];
    expect(drawnImports(imports, new Set(['a.css', 'b.css']))).toEqual([
      { from: 'a.css', to: 'b.css', via: ['hub.css'] },
    ]);
  });
});

describe('importChainEdges', () => {
  const g = (file: string, level: number): ChainGroup => ({ id: `fg:${level}:${file}`, level, file });

  it('loops round the left of a column when both files have a group in it', () => {
    const [e] = importChainEdges([{ from: 'a.css', to: 'b.css', via: [] }], [g('a.css', 1), g('b.css', 1), g('b.css', 0)]);
    expect(e).toMatchObject({
      source: 'fg:1:a.css', target: 'fg:1:b.css', type: 'importChain',
      sourceHandle: IMPORT_HANDLE.outLeft, targetHandle: IMPORT_HANDLE.inLeft, data: { loop: true },
    });
  });

  it('crosses to the nearest column otherwise, leaving and arriving on the facing sides', () => {
    const right = importChainEdges([{ from: 'a.css', to: 'b.css', via: [] }], [g('a.css', 0), g('b.css', 1), g('b.css', 2)])[0];
    expect(right).toMatchObject({ target: 'fg:1:b.css', sourceHandle: IMPORT_HANDLE.outRight, targetHandle: IMPORT_HANDLE.inLeft, data: { loop: false } });
    const left = importChainEdges([{ from: 'a.css', to: 'b.css', via: [] }], [g('a.css', 2), g('b.css', 0)])[0];
    expect(left).toMatchObject({ sourceHandle: IMPORT_HANDLE.outLeft, targetHandle: IMPORT_HANDLE.inRight });
  });

  it('prefers the leftmost column when two are as close', () => {
    const [e] = importChainEdges([{ from: 'a.css', to: 'b.css', via: [] }],
      [g('a.css', 2), g('a.css', 0), g('b.css', 2), g('b.css', 0)]);
    expect(e).toMatchObject({ source: 'fg:0:a.css', target: 'fg:0:b.css' });
  });

  it('is one line per import, and none for a file with no group', () => {
    const edges = importChainEdges(
      [{ from: 'a.css', to: 'b.css', via: [] }, { from: 'a.css', to: 'gone.css', via: [] }],
      [g('a.css', 0), g('a.css', 1), g('b.css', 0), g('b.css', 1)],
    );
    expect(edges).toHaveLength(1);
  });

  it('is not something to select, delete or tab to', () => {
    const [e] = importChainEdges([{ from: 'a.css', to: 'b.css', via: [] }], [g('a.css', 0), g('b.css', 0)]);
    expect(e).toMatchObject({ selectable: false, deletable: false, focusable: false });
  });
});
