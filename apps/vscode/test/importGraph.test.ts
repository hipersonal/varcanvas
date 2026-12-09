import { describe, it, expect } from 'vitest';
import {
  parseImports, resolveRelative, buildLoadOrder, layerOrder, comparePrecedence, orderKnownFiles,
  importEdges,
} from '../src/lib/importGraph';

/** A tiny in-memory workspace: path → contents. */
const fsOf = (files: Record<string, string>) => (p: string) => files[p];

describe('parseImports', () => {
  it('reads the quoted and url() forms', () => {
    const imports = parseImports(`@import "a.css";\n@import url(b.css);\n@import url('c.css');`, 'main.css');
    expect(imports.map(i => i.href)).toEqual(['a.css', 'b.css', 'c.css']);
    expect(imports.map(i => i.resolved)).toEqual(['a.css', 'b.css', 'c.css']);
  });

  it('captures layer() and conditions', () => {
    const [layered, media] = parseImports(
      `@import "base.css" layer(tokens);\n@import "wide.css" screen and (min-width: 40em);`,
      'main.css',
    );
    expect(layered.layer).toBe('tokens');
    expect(layered.conditions).toBeUndefined();
    expect(media.layer).toBeUndefined();
    expect(media.conditions).toBe('screen and (min-width: 40em)');
  });

  it('treats a bare layer keyword as an anonymous layer', () => {
    expect(parseImports('@import "a.css" layer;', 'main.css')[0].layer).toBe('');
  });

  it('marks URLs as external and leaves them unresolved', () => {
    const [imp] = parseImports('@import url("https://cdn.example.com/x.css");', 'main.css');
    expect(imp.external).toBe(true);
    expect(imp.resolved).toBeUndefined();
  });

  it('ignores an @import inside a comment', () => {
    const imports = parseImports('/* @import "ghost.css"; */\n@import "real.css";', 'main.css');
    expect(imports.map(i => i.href)).toEqual(['real.css']);
  });

  it('resolves relative to the importing file', () => {
    const [imp] = parseImports('@import "../base/b.css";', 'tokens/main.css');
    expect(imp.resolved).toBe('base/b.css');
  });
});

describe('resolveRelative', () => {
  it('collapses . and .. against the importing file directory', () => {
    expect(resolveRelative('src/css/main.css', './a.css')).toBe('src/css/a.css');
    expect(resolveRelative('src/css/main.css', '../b.css')).toBe('src/b.css');
    expect(resolveRelative('src/css/main.css', '../../c.css')).toBe('c.css');
  });

  it('treats a leading slash as workspace-root relative', () => {
    expect(resolveRelative('src/css/main.css', '/tokens/d.css')).toBe('tokens/d.css');
  });
});

describe('buildLoadOrder', () => {
  it('puts imported files before the file that imports them', () => {
    const order = buildLoadOrder('main.css', fsOf({
      'main.css':   '@import "base.css";\n@import "brand.css";\n:root { --x: 1px; }',
      'base.css':   ':root { --x: 0; }',
      'brand.css':  ':root { --x: 2px; }',
    }));
    expect(order.files).toEqual(['base.css', 'brand.css', 'main.css']);
    expect(order.method).toBe('import-graph');
  });

  it('walks nested imports depth first', () => {
    const order = buildLoadOrder('main.css', fsOf({
      'main.css':    '@import "a.css";\n@import "c.css";',
      'a.css':       '@import "b.css";',
      'b.css':       ':root{}',
      'c.css':       ':root{}',
    }));
    expect(order.files).toEqual(['b.css', 'a.css', 'c.css', 'main.css']);
  });

  it('keeps the first occurrence of a file imported twice, and records it', () => {
    const order = buildLoadOrder('main.css', fsOf({
      'main.css': '@import "a.css";\n@import "b.css";',
      'a.css':    '@import "shared.css";',
      'b.css':    '@import "shared.css";',
      'shared.css': ':root{}',
    }));
    expect(order.files).toEqual(['shared.css', 'a.css', 'b.css', 'main.css']);
    expect(order.duplicates).toEqual(['shared.css']);
  });

  it('stops on a cycle instead of hanging, and reports the path', () => {
    const order = buildLoadOrder('a.css', fsOf({
      'a.css': '@import "b.css";',
      'b.css': '@import "a.css";',
    }));
    expect(order.files).toEqual(['b.css', 'a.css']);
    expect(order.cycles).toEqual([['a.css', 'b.css', 'a.css']]);
  });

  it('records a missing file as unresolved rather than throwing', () => {
    const order = buildLoadOrder('main.css', fsOf({ 'main.css': '@import "gone.css";' }));
    expect(order.unresolved).toEqual(['gone.css']);
    expect(order.files).toEqual(['main.css']);
  });

  it('records an external stylesheet as unresolved', () => {
    const order = buildLoadOrder('main.css', fsOf({
      'main.css': '@import url("https://cdn.example.com/x.css");',
    }));
    expect(order.unresolved).toEqual(['https://cdn.example.com/x.css']);
  });
});

describe('layerOrder', () => {
  it('takes the order from the @layer statement', () => {
    const layers = layerOrder(['main.css'], fsOf({
      'main.css': '@layer reset, tokens, components;',
    }));
    expect(layers).toEqual(['reset', 'tokens', 'components']);
  });

  it('appends layers first seen as a block', () => {
    const layers = layerOrder(['main.css'], fsOf({
      'main.css': '@layer reset, tokens;\n@layer utilities { :root{} }',
    }));
    expect(layers).toEqual(['reset', 'tokens', 'utilities']);
  });

  it('keeps a layer at the position of its first mention', () => {
    const layers = layerOrder(['a.css', 'b.css'], fsOf({
      'a.css': '@layer reset, tokens;',
      'b.css': '@layer tokens { :root{} }\n@layer extra { :root{} }',
    }));
    expect(layers).toEqual(['reset', 'tokens', 'extra']);
  });

  it('ignores anonymous layer blocks', () => {
    expect(layerOrder(['a.css'], fsOf({ 'a.css': '@layer { :root{} }' }))).toEqual([]);
  });
});

describe('comparePrecedence', () => {
  const layers = ['reset', 'tokens', 'components'];

  it('lets a later file win, all else equal', () => {
    expect(comparePrecedence({ fileIndex: 3 }, { fileIndex: 1 }, layers)).toBeGreaterThan(0);
  });

  it('lets a later layer win even when it loads first', () => {
    const early = { fileIndex: 0, layer: 'components' };
    const late  = { fileIndex: 9, layer: 'reset' };
    expect(comparePrecedence(early, late, layers)).toBeGreaterThan(0);
  });

  it('lets unlayered beat every layer, whenever it loads', () => {
    const unlayered = { fileIndex: 0 };
    const layered   = { fileIndex: 9, layer: 'components' };
    expect(comparePrecedence(unlayered, layered, layers)).toBeGreaterThan(0);
  });

  it('ranks an anonymous layer as layered, not as unlayered', () => {
    const anon      = { fileIndex: 9, layer: '' };
    const unlayered = { fileIndex: 0 };
    expect(comparePrecedence(anon, unlayered, layers)).toBeLessThan(0);
  });

  it('falls back to file order inside one layer', () => {
    const a = { fileIndex: 1, layer: 'tokens' };
    const b = { fileIndex: 5, layer: 'tokens' };
    expect(comparePrecedence(a, b, layers)).toBeLessThan(0);
  });
});

describe('orderKnownFiles', () => {
  it('orders the known files by the import chain', () => {
    const files = { 
      'main.css':  '@import "tokens/base.css";\n@import "tokens/brand.css";',
      'tokens/base.css':  ':root{}',
      'tokens/brand.css': ':root{}',
    };
    const out = orderKnownFiles(
      ['tokens/brand.css', 'main.css', 'tokens/base.css'], 'main.css', fsOf(files),
    );
    expect(out.fileOrder).toEqual(['tokens/base.css', 'tokens/brand.css', 'main.css']);
    expect(out.method).toBe('import-graph');
  });

  it('downgrades to unknown when a known file is outside the chain', () => {
    const out = orderKnownFiles(['main.css', 'orphan.css'], 'main.css', fsOf({
      'main.css': ':root{}',
    }));
    expect(out.method).toBe('unknown');
    // The un-derivable file goes first, so the derived tail keeps last-wins.
    expect(out.fileOrder).toEqual(['orphan.css', 'main.css']);
  });

  it('falls back to folder-then-alphabetical with no source of truth', () => {
    const out = orderKnownFiles(
      ['z/a.css', 'a/b.css', 'a/a.css'], undefined, fsOf({}),
    );
    expect(out.fileOrder).toEqual(['a/a.css', 'a/b.css', 'z/a.css']);
    expect(out.method).toBe('unknown');
    expect(out.layers).toEqual([]);
  });

  it('carries the layer order derived from the chain', () => {
    const out = orderKnownFiles(['main.css'], 'main.css', fsOf({
      'main.css': '@layer reset, tokens;\n:root{}',
    }));
    expect(out.layers).toEqual(['reset', 'tokens']);
  });
});

describe('importEdges (VAR-172)', () => {
  const files: Record<string, string> = {
    'styles/index.css':        `@import "./tokens/base.css" layer(tokens);\n@import url('./tokens/theme.css') screen;\n@import "https://cdn.example/x.css";\n@import "./missing.css";`,
    'styles/tokens/base.css':  `:root { --a: 1; }`,
    'styles/tokens/theme.css': `@import "./base.css";\n:root { --b: var(--a); }`,
    'loop/a.css':              `@import "./b.css";`,
    'loop/b.css':              `@import "./a.css";`,
  };
  const read = (f: string) => files[f];

  it('lists every import between workspace files, in the order written, with its layer and conditions', () => {
    expect(importEdges(['styles/index.css'], read)).toEqual([
      { from: 'styles/index.css',        to: 'styles/tokens/base.css', layer: 'tokens' },
      { from: 'styles/index.css',        to: 'styles/tokens/theme.css', conditions: 'screen' },
      { from: 'styles/tokens/theme.css', to: 'styles/tokens/base.css' },
    ]);
  });

  it('leaves out URLs and files that do not exist', () => {
    const to = importEdges(['styles/index.css'], read).map(e => e.to);
    expect(to).not.toContain('https://cdn.example/x.css');
    expect(to).not.toContain('styles/missing.css');
  });

  it('lists each pair once however many starts reach it', () => {
    const edges = importEdges(['styles/index.css', 'styles/tokens/theme.css', 'styles/tokens/base.css'], read);
    expect(edges).toHaveLength(3);
  });

  it('stops at a cycle', () => {
    expect(importEdges(['loop/a.css'], read)).toEqual([
      { from: 'loop/a.css', to: 'loop/b.css' },
      { from: 'loop/b.css', to: 'loop/a.css' },
    ]);
  });
});
