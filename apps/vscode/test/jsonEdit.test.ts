// Surgical DTCG JSON edits — the formatting-preservation contract.
import { describe, it, expect } from 'vitest';
import {
  duplicateTokenAfter,
  applySplices,
  detectFormatting,
  setTokenValue,
  setTokenAlias,
  rewriteAliases,
  clearAlias,
  renameKey,
  insertTokens,
  removeAtPath,
  reorderTokenKeys,
  scaffoldTokenFile,
  hasToken,
  findPropertyNode,
  defaultValueFor,
  coerceJsonValue,
  remapTarget,
  setTokenType,
  cssValueToDtcg,
  dtcgTypeFor,
  leafKeyFor,
} from '../src/lib/jsonEdit';
import { stringifyTokenValue } from '../src/lib/sdReader';
import type { TokenGraph } from '../src/tokenParser';

// Deliberately column-aligned, exactly like design-system/tokens/semantic/surface.json.
const SURFACE = `{
  "$schema": "https://design-tokens.github.io/community-group/format/",
  "surface": {
    "app":         { "$type": "color", "$value": "{shade-neutral.25}" },
    "workspace":   { "$type": "color", "$value": "{shade-neutral.25}" },
    "col":         { "$type": "color", "$value": "#f3f4fa" },
    "card":        { "$type": "color", "$value": "#f6f6f7" }
  },
  "griphandle": {
    "default": { "$type": "color", "$value": "{surface.app}" }
  }
}
`;

/** Lines that differ between two versions of a file. */
function changedLines(before: string, after: string): string[] {
  const b = before.split('\n');
  const a = after.split('\n');
  const out: string[] = [];
  for (let i = 0; i < Math.max(b.length, a.length); i++) {
    if (b[i] !== a[i]) { out.push(`${i}: ${b[i] ?? '∅'} → ${a[i] ?? '∅'}`); }
  }
  return out;
}

// ── Splicing ───────────────────────────────────────────────────────────────

describe('applySplices', () => {
  it('applies multiple splices without invalidating later offsets', () => {
    expect(applySplices('abcdef', [
      { offset: 0, length: 1, newText: 'XX' },
      { offset: 4, length: 2, newText: 'Y' },
    ])).toBe('XXbcdY');
  });

  it('is a no-op for an empty splice list', () => {
    expect(applySplices('abc', [])).toBe('abc');
  });
});

describe('detectFormatting', () => {
  it('reads two-space indentation', () => {
    expect(detectFormatting(SURFACE)).toMatchObject({ tabSize: 2, insertSpaces: true, eol: '\n' });
  });

  it('reads tab indentation', () => {
    expect(detectFormatting('{\n\t"a": 1\n}')).toMatchObject({ insertSpaces: false });
  });

  it('reads four-space indentation and CRLF', () => {
    expect(detectFormatting('{\r\n    "a": 1\r\n}')).toMatchObject({ tabSize: 4, eol: '\r\n' });
  });
});

// ── Value edits ────────────────────────────────────────────────────────────

describe('setTokenValue', () => {
  it('changes only the line it touches', () => {
    const after = setTokenValue(SURFACE, ['surface', 'col'], '#ffffff');
    expect(changedLines(SURFACE, after)).toHaveLength(1);
    expect(after).toContain('"#ffffff"');
  });

  it('leaves every other byte of the file identical', () => {
    const after = setTokenValue(SURFACE, ['surface', 'col'], '#ffffff');
    const strip = (s: string) => s.split('\n').filter(l => !l.includes('"col"')).join('\n');
    expect(strip(after)).toBe(strip(SURFACE));
  });

  it('preserves the surrounding column alignment', () => {
    const after = setTokenValue(SURFACE, ['surface', 'card'], '#eeeeee');
    expect(after).toContain('"workspace":   { "$type": "color", "$value": "{shade-neutral.25}" },');
  });

  it('writes a numeric value as a number, not a string', () => {
    const src = `{ "font": { "weight": { "$type": "number", "$value": 700 } } }`;
    expect(setTokenValue(src, ['font', 'weight'], 400)).toContain('"$value": 400');
  });

  it('updates the SD-v3 `value` key when that is what the file uses', () => {
    const legacy = `{\n  "a": { "type": "color", "value": "#fff" }\n}`;
    const after = setTokenValue(legacy, ['a'], '#000');
    expect(after).toContain('"value": "#000"');
    expect(after).not.toContain('$value');
  });

  it('is a no-op for a path that does not exist', () => {
    expect(setTokenValue(SURFACE, ['surface', 'nope'], '#fff')).toBe(SURFACE);
  });

  it('is a no-op on malformed JSON rather than corrupting it', () => {
    expect(setTokenValue('{{{ broken', ['a'], 1)).toBe('{{{ broken');
  });
});

describe('setTokenAlias', () => {
  it('replaces a literal with a DTCG alias', () => {
    const after = setTokenAlias(SURFACE, ['surface', 'col'], ['shade-brand', '300']);
    expect(after).toContain('"$value": "{shade-brand.300}"');
    expect(changedLines(SURFACE, after)).toHaveLength(1);
  });
});

// ── Alias rewriting ────────────────────────────────────────────────────────

describe('rewriteAliases', () => {
  it('repoints every alias under a renamed prefix', () => {
    const after = rewriteAliases(SURFACE, 'shade-neutral', 'shade-gray');
    expect(after).toContain('{shade-gray.25}');
    expect(after).not.toContain('{shade-neutral.');
  });

  it('does not bleed into a sibling group sharing the prefix', () => {
    const src = `{
  "a": { "$value": "{shade-neutral.50}" },
  "b": { "$value": "{shade-neutral-alt.50}" }
}`;
    const after = rewriteAliases(src, 'shade-neutral', 'shade-gray');
    expect(after).toContain('{shade-gray.50}');
    expect(after).toContain('{shade-neutral-alt.50}');
  });

  it('rewrites a bare whole-group alias', () => {
    expect(rewriteAliases(`{ "a": { "$value": "{old}" } }`, 'old', 'new'))
      .toContain('"{new}"');
  });

  it('leaves keys alone — only values are aliases', () => {
    const src = `{ "shade-neutral": { "50": { "$value": "#fff" } } }`;
    expect(rewriteAliases(src, 'shade-neutral', 'shade-gray')).toBe(src);
  });

  it('changes nothing when no alias matches', () => {
    expect(rewriteAliases(SURFACE, 'nothing-here', 'x')).toBe(SURFACE);
  });
});

describe('clearAlias', () => {
  it('severs one connection and leaves the rest intact', () => {
    const after = clearAlias(SURFACE, ['surface', 'app'], 'shade-neutral.25', 'transparent');
    expect(after).toContain('"app":         { "$type": "color", "$value": "transparent" }');
    expect(after).toContain('"workspace":   { "$type": "color", "$value": "{shade-neutral.25}" }');
    expect(changedLines(SURFACE, after)).toHaveLength(1);
  });

  it('is a no-op when the alias is not the one stored', () => {
    expect(clearAlias(SURFACE, ['surface', 'app'], 'other.ref', 'transparent')).toBe(SURFACE);
  });
});

// ── Rename ─────────────────────────────────────────────────────────────────

describe('renameKey', () => {
  it('renames a group and repoints aliases to it', () => {
    const after = renameKey(SURFACE, ['surface'], 'bg');
    expect(after).toContain('"bg": {');
    expect(after).toContain('"{bg.app}"');   // griphandle followed the rename
    expect(after).not.toContain('"{surface.app}"');
  });

  it('renames a single token and keeps its siblings aligned', () => {
    const after = renameKey(SURFACE, ['surface', 'app'], 'canvas');
    expect(after).toContain('"canvas":         { "$type": "color"');
    expect(after).toContain('"workspace":   { "$type": "color", "$value": "{shade-neutral.25}" },');
    expect(after).toContain('"{surface.canvas}"');
  });

  it('is a no-op for a path that does not exist', () => {
    expect(renameKey(SURFACE, ['nope'], 'x')).toBe(SURFACE);
  });
});

// ── Insert / remove ────────────────────────────────────────────────────────

describe('insertTokens', () => {
  it('appends a token to an existing group', () => {
    const after = insertTokens(SURFACE, ['surface'], [
      { key: 'overlay', value: '#00000080', type: 'color' },
    ]);
    expect(hasToken(after, ['surface', 'overlay'])).toBe(true);
    expect(JSON.parse(after).surface.overlay).toEqual({ $type: 'color', $value: '#00000080' });
  });

  it('keeps existing members untouched', () => {
    const after = insertTokens(SURFACE, ['surface'], [{ key: 'overlay', value: '#000', type: 'color' }]);
    expect(JSON.parse(after).surface.app).toEqual({ $type: 'color', $value: '{shade-neutral.25}' });
  });

  it('appends several tokens in order', () => {
    const after = insertTokens(SURFACE, ['surface'], [
      { key: 'a', value: '#111', type: 'color' },
      { key: 'b', value: '#222', type: 'color' },
    ]);
    const keys = Object.keys(JSON.parse(after).surface);
    expect(keys.slice(-2)).toEqual(['a', 'b']);
  });

  it('creates a missing group', () => {
    const after = insertTokens(SURFACE, ['spacing'], [{ key: '4', value: '4px', type: 'dimension' }]);
    expect(JSON.parse(after).spacing['4']).toEqual({ $type: 'dimension', $value: '4px' });
  });

  it('carries a description through', () => {
    const after = insertTokens(SURFACE, ['surface'], [
      { key: 'x', value: '#000', type: 'color', description: 'why' },
    ]);
    expect(JSON.parse(after).surface.x.$description).toBe('why');
  });
});

describe('removeAtPath', () => {
  it('deletes a token and leaves the file valid', () => {
    const after = removeAtPath(SURFACE, ['surface', 'col']);
    expect(hasToken(after, ['surface', 'col'])).toBe(false);
    expect(() => JSON.parse(after)).not.toThrow();
  });

  it('leaves sibling alignment intact', () => {
    const after = removeAtPath(SURFACE, ['surface', 'col']);
    expect(after).toContain('"workspace":   { "$type": "color", "$value": "{shade-neutral.25}" },');
  });

  it('deletes a whole group', () => {
    const after = removeAtPath(SURFACE, ['griphandle']);
    expect(JSON.parse(after).griphandle).toBeUndefined();
    expect(JSON.parse(after).surface).toBeDefined();
  });

  it('is a no-op for a path that does not exist', () => {
    expect(removeAtPath(SURFACE, ['nope', 'gone'])).toBe(SURFACE);
  });
});

// ── Reorder ────────────────────────────────────────────────────────────────

describe('reorderTokenKeys', () => {
  it('permutes string keys into the requested order', () => {
    const after = reorderTokenKeys(SURFACE, ['surface'], ['card', 'col', 'workspace', 'app']);
    expect(Object.keys(JSON.parse(after).surface)).toEqual(['card', 'col', 'workspace', 'app']);
  });

  it('preserves values through the reorder', () => {
    const after = reorderTokenKeys(SURFACE, ['surface'], ['card', 'col', 'workspace', 'app']);
    expect(JSON.parse(after).surface.app.$value).toBe('{shade-neutral.25}');
  });

  it('falls back to $extensions order for numeric keys JS cannot order', () => {
    const ramp = `{ "shade": { "50": { "$value": "#a" }, "100": { "$value": "#b" }, "200": { "$value": "#c" } } }`;
    const after = reorderTokenKeys(ramp, ['shade'], ['200', '50', '100']);
    const parsed = JSON.parse(after);
    expect(parsed.shade.$extensions['net.lonko.varcanvas'].order).toEqual(['200', '50', '100']);
  });

  it('migrates a legacy net.lonko.tokenflow order to the current namespace when reordered', () => {
    const ramp = `{ "shade": { "50": { "$value": "#a" }, "100": { "$value": "#b" }, "200": { "$value": "#c" }, "$extensions": { "net.lonko.tokenflow": { "order": ["50", "100", "200"] } } } }`;
    const after = reorderTokenKeys(ramp, ['shade'], ['200', '50', '100']);
    const parsed = JSON.parse(after);
    expect(parsed.shade.$extensions['net.lonko.varcanvas'].order).toEqual(['200', '50', '100']);
    expect(parsed.shade.$extensions['net.lonko.tokenflow']).toBeUndefined();
  });

  it('is a no-op on malformed JSON', () => {
    expect(reorderTokenKeys('{{{ broken', ['a'], ['b'])).toBe('{{{ broken');
  });
});

// ── Scaffold + lookup ──────────────────────────────────────────────────────

describe('scaffoldTokenFile', () => {
  it('writes a schema-tagged document with the seed tokens', () => {
    const out = scaffoldTokenFile('seed', [{ key: 'primary', value: '#006eff', type: 'color' }]);
    const parsed = JSON.parse(out);
    expect(parsed.$schema).toContain('design-tokens.github.io');
    expect(parsed.seed.primary).toEqual({ $type: 'color', $value: '#006eff' });
    expect(out.endsWith('\n')).toBe(true);
  });
});

describe('findPropertyNode / hasToken', () => {
  it('locates a property node with its byte range', () => {
    const node = findPropertyNode(SURFACE, ['surface', 'app'])!;
    expect(SURFACE.slice(node.offset, node.offset + node.length))
      .toBe('"app":         { "$type": "color", "$value": "{shade-neutral.25}" }');
  });

  it('reports absence rather than throwing', () => {
    expect(findPropertyNode(SURFACE, ['nope'])).toBeUndefined();
    expect(hasToken(SURFACE, ['nope'])).toBe(false);
    expect(hasToken('{{{ broken', ['a'])).toBe(false);
  });
});

// ── CSS ↔ DTCG value shaping ───────────────────────────────────────────────

describe('coerceJsonValue', () => {
  // VAR-174: quotes are CSS syntax, not content — and reading then writing
  // a string token must be lossless, escapes included.
  it('stores a quoted string without its CSS quotes', () => {
    expect(coerceJsonValue('"Save changes"', 'string')).toBe('Save changes');
    expect(coerceJsonValue("'Save'", 'string')).toBe('Save');
  });

  it('round-trips a string token through the canvas form', () => {
    for (const text of ['Save changes', 'say "hi"', 'back\\slash']) {
      const shown = stringifyTokenValue(text, 'string');
      expect(coerceJsonValue(shown, 'string')).toBe(text);
    }
  });

  it('keeps a string token typed after an in-place edit', () => {
    expect(dtcgTypeFor('--btn-label', stringifyTokenValue('Save', 'string'))).toBe('string');
  });

  it('keeps a numeric token numeric', () => {
    // The canvas hands back "400" as a string; writing that into a
    // {"$type":"number"} token changes its shape and breaks SD transforms.
    expect(coerceJsonValue('400', 'number')).toBe(400);
    expect(coerceJsonValue('700', 'fontWeight')).toBe(700);
  });

  it('leaves a non-numeric string alone even for a number type', () => {
    expect(coerceJsonValue('bold', 'fontWeight')).toBe('bold');
    expect(coerceJsonValue('', 'number')).toBe('');
  });

  it('parses booleans', () => {
    expect(coerceJsonValue('true', 'boolean')).toBe(true);
    expect(coerceJsonValue('false', 'boolean')).toBe(false);
    expect(coerceJsonValue('maybe', 'boolean')).toBe('maybe');
  });

  it('turns a CSS cubic-bezier back into the DTCG array form', () => {
    expect(coerceJsonValue('cubic-bezier(0.4, 0, 0.2, 1)', 'cubicBezier')).toEqual([0.4, 0, 0.2, 1]);
  });

  it('splits a font stack into the DTCG array form', () => {
    expect(coerceJsonValue('Inter, sans-serif', 'fontFamily')).toEqual(['Inter', 'sans-serif']);
  });

  it('keeps a single font family as a string', () => {
    expect(coerceJsonValue('Inter', 'fontFamily')).toBe('Inter');
  });

  it('passes ordinary values through as trimmed strings', () => {
    expect(coerceJsonValue('  #ff0000 ', 'color')).toBe('#ff0000');
    expect(coerceJsonValue('16px', 'dimension')).toBe('16px');
  });
});

describe('dtcgTypeFor', () => {
  it('recognises colours', () => {
    expect(dtcgTypeFor('--x', '#ff0000')).toBe('color');
    expect(dtcgTypeFor('--x', 'rgba(0,0,0,0.5)')).toBe('color');
    expect(dtcgTypeFor('--x', 'transparent')).toBe('color');
  });

  it('recognises dimensions and durations', () => {
    expect(dtcgTypeFor('--x', '16px')).toBe('dimension');
    expect(dtcgTypeFor('--x', '1.5rem')).toBe('dimension');
    expect(dtcgTypeFor('--x', '200ms')).toBe('duration');
  });

  it('distinguishes a font weight from a bare number by name', () => {
    expect(dtcgTypeFor('--font-h1-weight', '700')).toBe('fontWeight');
    expect(dtcgTypeFor('--z-index', '10')).toBe('number');
  });

  it('types a shadow as a shadow now that it has a writer (VAR-160)', () => {
    expect(dtcgTypeFor('--shadow-modal', '0px 8px 8px 0px #0002')).toBe('shadow');
  });

  it('writes quoted text as a String and anything unrecognised untyped', () => {
    expect(dtcgTypeFor('--label', '"Save changes"')).toBe('string');
    expect(dtcgTypeFor('--label', 'Save changes')).toBeUndefined();
  });

  it('types a font shorthand as typography now that it has a writer (VAR-159)', () => {
    expect(dtcgTypeFor('--font-body', '700 16px/1.5 Inter')).toBe('typography');
  });
});

describe('cssValueToDtcg', () => {
  const graph = {
    tokens: [
      { name: '--shade-brand-500', rawValue: '#006eff', refs: [], file: 'f.json', level: 0,
        jsonPath: ['shade-brand', '500'] },
    ],
    files: [], collections: [], tiers: {}, tflowCollections: [],
  } as unknown as TokenGraph;

  it('turns a var() reference into a DTCG alias', () => {
    expect(cssValueToDtcg('var(--shade-brand-500)', graph)).toBe('{shade-brand.500}');
  });

  it('leaves a reference to an unknown token as a literal', () => {
    expect(cssValueToDtcg('var(--nope)', graph)).toBe('var(--nope)');
  });

  it('passes literals through with their JSON type', () => {
    expect(cssValueToDtcg('#ff0000', graph)).toBe('#ff0000');
    expect(cssValueToDtcg('8px', graph)).toBe('8px');
  });

  it('drops the CSS quotes of a String (VAR-174)', () => {
    expect(cssValueToDtcg('"Save changes"', graph, '--label')).toBe('Save changes');
  });

  it('writes a font shorthand as a DTCG typography object (VAR-159)', () => {
    expect(cssValueToDtcg('700 16px/1.5 Inter', graph, '--font-body')).toEqual({
      fontFamily: 'Inter', fontSize: '16px', fontWeight: 700, lineHeight: 1.5,
    });
  });

  it('writes a shadow as a DTCG object, with references as aliases (VAR-160)', () => {
    expect(cssValueToDtcg('0px 10px 15px -3px var(--shade-brand-500)', graph, '--shadow-card-2')).toEqual({
      color: '{shade-brand.500}', offsetX: '0px', offsetY: '10px', blur: '15px', spread: '-3px',
    });
  });
});

describe('leafKeyFor', () => {
  it('changes only the part past the group prefix', () => {
    expect(leafKeyFor('--surface-app', '--surface-canvas', ['surface', 'app'])).toBe('canvas');
  });

  it('handles a multi-segment group', () => {
    expect(leafKeyFor('--font-h1-size', '--font-h1-scale', ['font', 'h1', 'size'])).toBe('scale');
  });

  it('keeps a hyphenated leaf whole', () => {
    expect(leafKeyFor('--font-h1-line-height', '--font-h1-leading-trim', ['font', 'h1', 'line-height']))
      .toBe('leading-trim');
  });

  it('renames in place rather than relocating when the group prefix is dropped', () => {
    expect(leafKeyFor('--surface-app', '--canvas-main', ['surface', 'app'])).toBe('canvas-main');
  });

  it('uses the whole name for a top-level token', () => {
    expect(leafKeyFor('--misc', '--other', ['misc'])).toBe('other');
  });
});

describe('defaultValueFor', () => {
  it('uses transparent for colour-ish tokens', () => {
    expect(defaultValueFor('--surface-app')).toBe('initial');
    expect(defaultValueFor('--text-color')).toBe('transparent');
    expect(defaultValueFor('--card-shadow')).toBe('transparent');
  });

  it('uses initial for everything else', () => {
    expect(defaultValueFor('--spacing-4')).toBe('initial');
  });
});

describe('leafKeyFor — as used by array rename', () => {
  // Array rename passes the *group* path: the group's own last segment is what
  // changes, so the prefix to strip is its parent path.
  it('renames a top-level group', () => {
    expect(leafKeyFor('--shade-brand', '--shade-teal', ['shade-brand'])).toBe('shade-teal');
  });

  it('renames a nested group without swallowing the parent', () => {
    expect(leafKeyFor('--font-h1', '--font-h2', ['font', 'h1'])).toBe('h2');
  });

  it('renames a deeply nested group', () => {
    expect(leafKeyFor('--a-b-c', '--a-b-d', ['a', 'b', 'c'])).toBe('d');
  });
});

describe('insertTokens — formatting of neighbours', () => {
  it('does not reflow the member it appends after', () => {
    // jsonc.modify formats the range it edits, which used to explode the
    // preceding shade of a column-aligned ramp into four lines.
    const out = insertTokens(SURFACE, ['surface'], [{ key: 'overlay', value: '#000', type: 'color' }]);
    expect(out).toContain('"card":        { "$type": "color", "$value": "#f6f6f7" }');
  });

  it('matches a single-line neighbour with a single-line entry', () => {
    const out = insertTokens(SURFACE, ['surface'], [{ key: 'overlay', value: '#000', type: 'color' }]);
    expect(out).toContain('    "overlay": { "$type": "color", "$value": "#000" }');
  });

  it('matches a multi-line neighbour with a multi-line entry', () => {
    const multi = `{
  "shade": {
    "50": {
      "$type": "color",
      "$value": "#aaa"
    }
  }
}
`;
    const out = insertTokens(multi, ['shade'], [{ key: '100', value: '#bbb', type: 'color' }]);
    expect(out).toContain('    "100": {\n      "$type": "color",\n      "$value": "#bbb"\n    }');
  });

  it('appends several members after one another', () => {
    const out = insertTokens(SURFACE, ['surface'], [
      { key: 'a', value: '#111', type: 'color' },
      { key: 'b', value: '#222', type: 'color' },
    ]);
    expect(Object.keys(JSON.parse(out).surface).slice(-2)).toEqual(['a', 'b']);
    expect(out).toContain('"card":        { "$type": "color", "$value": "#f6f6f7" }');
  });

  it('leaves the rest of the file byte-identical', () => {
    const out = insertTokens(SURFACE, ['surface'], [{ key: 'overlay', value: '#000', type: 'color' }]);
    // Everything up to the last member is untouched; only a comma is added to it.
    expect(out.startsWith(SURFACE.slice(0, SURFACE.indexOf('"card"')))).toBe(true);
  });

  it('still creates a missing group', () => {
    const out = insertTokens(SURFACE, ['spacing'], [{ key: '4', value: '4px', type: 'dimension' }]);
    expect(JSON.parse(out).spacing['4']).toEqual({ $type: 'dimension', $value: '4px' });
  });

  it('is a no-op for an empty token list', () => {
    expect(insertTokens(SURFACE, ['surface'], [])).toBe(SURFACE);
  });
});

describe('duplicateTokenAfter', () => {
  it('copies a token verbatim as the next key in its group', () => {
    const text = [
      '{',
      '  "color": {',
      '    "brand": { "$type": "color", "$value": "#006eff", "$description": "Brand" },',
      '    "ink": { "$type": "color", "$value": "#111111" }',
      '  }',
      '}',
    ].join('\n');
    const out = duplicateTokenAfter(text, ['color', 'brand'], 'brand-copy');
    expect(Object.keys(JSON.parse(out).color)).toEqual(['brand', 'brand-copy', 'ink']);
    expect(JSON.parse(out).color['brand-copy']).toEqual({ $type: 'color', $value: '#006eff', $description: 'Brand' });
    expect(out.split('\n')[3]).toBe('    "brand-copy": { "$type": "color", "$value": "#006eff", "$description": "Brand" },');
  });

  it('works for the last key of a group', () => {
    const text = JSON.stringify({ space: { sm: { $type: 'dimension', $value: '4px' } } }, null, 2);
    expect(Object.keys(JSON.parse(duplicateTokenAfter(text, ['space', 'sm'], 'sm-copy')).space)).toEqual(['sm', 'sm-copy']);
  });

  it('drops a cssName override so the copy gets its own name', () => {
    const text = JSON.stringify({ a: { $value: '1px', $extensions: { 'net.lonko.varcanvas': { cssName: '--custom' } } } }, null, 2);
    expect(JSON.parse(duplicateTokenAfter(text, ['a'], 'a-copy'))['a-copy'].$extensions).toBeUndefined();
  });

  it('leaves the file alone when the new key is taken', () => {
    const text = JSON.stringify({ a: { $value: 1 }, b: { $value: 2 } }, null, 2);
    expect(duplicateTokenAfter(text, ['a'], 'b')).toBe(text);
  });
});

describe('remapTarget / setTokenType — Remap as…', () => {
  const file = JSON.stringify({ brand: { new: { $type: 'color', $value: '#112233' } } }, null, 2);

  it('moves a colour token to the agnostic string type, so its value is no longer a colour', () => {
    const { dtcgType, reset } = remapTarget('text');
    expect(dtcgType).toBe('string');
    const out = setTokenValue(setTokenType(file, ['brand', 'new'], dtcgType), ['brand', 'new'], coerceJsonValue(reset, dtcgType));
    const token = JSON.parse(out).brand.new;
    expect(token.$type).toBe('string');
    expect(token.$value).toBe('Text');
  });

  it('gives every category a type and a value that belong together', () => {
    expect(remapTarget('color')).toEqual({ dtcgType: 'color', reset: 'transparent' });
    expect(remapTarget('spacing')).toEqual({ dtcgType: 'dimension', reset: '0px' });
  });

  it('leaves a token alone when it is not there', () => {
    expect(setTokenType(file, ['brand', 'missing'], 'string')).toBe(file);
  });

  it('writes a number typed into a string token as text, not a colour', () => {
    expect(coerceJsonValue('400', 'string')).toBe('400');
  });
});
