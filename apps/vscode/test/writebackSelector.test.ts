import { describe, it, expect } from 'vitest';
import { permuteDecls } from '../src/lib/writeback';

// Selector-scoped permutation (#1). A themed stylesheet declares the same
// custom property twice; before this, `--a` appearing in two selectors made
// the slot count mismatch and the whole reorder silently no-opped, while a
// file whose names happened not to collide had its chunks swapped ACROSS the
// selector boundary — moving a base value into the dark block.

const THEMED = [
  ':root {',
  '  --a: 1px;',
  '  --b: 2px;',
  '}',
  '[data-theme="dark"] {',
  '  --a: 9px;',
  '  --b: 8px;',
  '}',
  '',
].join('\n');

const DISJOINT = [
  ':root {',
  '  --a: 1px;',
  '}',
  '[data-theme="dark"] {',
  '  --b: 2px;',
  '}',
  '',
].join('\n');

describe('permuteDecls — selector scoping', () => {
  it('reorders each selector block consistently instead of no-opping', () => {
    const out = permuteDecls(THEMED, ['--b', '--a']);
    expect(out).toBe([
      ':root {',
      '  --b: 2px;',
      '  --a: 1px;',
      '}',
      '[data-theme="dark"] {',
      '  --b: 8px;',
      '  --a: 9px;',
      '}',
      '',
    ].join('\n'));
  });

  it('keeps each declaration under its own selector (values never cross themes)', () => {
    const out = permuteDecls(THEMED, ['--b', '--a']);
    const root = out.slice(out.indexOf(':root'), out.indexOf('[data-theme'));
    const dark = out.slice(out.indexOf('[data-theme'));
    expect(root).toContain('--a: 1px;');   // base value stayed base
    expect(dark).toContain('--a: 9px;');   // dark value stayed dark
  });

  it('will not move a declaration into another selector to satisfy an order', () => {
    // --a and --b live in different blocks, so there is nothing to permute
    // within either: the text must come back untouched.
    expect(permuteDecls(DISJOINT, ['--b', '--a'])).toBe(DISJOINT);
  });

  it('leaves a selector alone when a name is declared twice inside it', () => {
    const twice = ':root {\n  --a: 1px;\n  --b: 2px;\n  --a: 3px;\n}\n';
    expect(permuteDecls(twice, ['--b', '--a'])).toBe(twice);
  });

  it('permutes a media-query theme block too', () => {
    const media = [
      ':root {',
      '  --a: 1px;',
      '  --b: 2px;',
      '}',
      '@media (prefers-color-scheme: dark) {',
      '  :root {',
      '    --a: 9px;',
      '    --b: 8px;',
      '  }',
      '}',
      '',
    ].join('\n');
    const out = permuteDecls(media, ['--b', '--a']);
    expect(out).toContain('  --b: 2px;\n  --a: 1px;');
    expect(out).toContain('    --b: 8px;\n    --a: 9px;');
  });
});
