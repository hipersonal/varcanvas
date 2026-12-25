// SPIKE01 — CSS write-back engine tests
import { describe, it, expect } from 'vitest';
import {
  scanDecls,
  declOrder,
  planArrayRename,
  renameTokensInText,
  permuteDecls,
  moveArray,
  insertDecls,
  insertSet,
  removeDecls,
  scaffoldStylesheet,
  setDeclValues,
} from '../src/lib/writeback';

const CSS = `/* header comment */
:root {
  --seed-primary: #1683ff;

  /* ── Fibonacci spacing ── */
  --spacing-2: 2px;
  --spacing-3: 3px;
  --spacing-5: 5px;

  --shade-neutral-50: #f0f0f0;
  --shade-neutral-100: #e5e6e6;
  --shade-neutral-alt-50: #ffeeee;

  --surface-app: var(--shade-neutral-50);
}

[data-theme="dark"] {
  --surface-app: var(--shade-neutral-100);
}
`;

describe('scanDecls', () => {
  it('returns declarations in file order with selectors', () => {
    const decls = scanDecls(CSS);
    expect(decls.map(d => d.name)).toEqual([
      '--seed-primary',
      '--spacing-2', '--spacing-3', '--spacing-5',
      '--shade-neutral-50', '--shade-neutral-100', '--shade-neutral-alt-50',
      '--surface-app',
      '--surface-app',
    ]);
    expect(decls[0].selector).toBe(':root');
    expect(decls[decls.length - 1].selector).toBe('[data-theme="dark"]');
  });

  it('captures values', () => {
    const decls = scanDecls(CSS);
    expect(decls.find(d => d.name === '--seed-primary')!.value).toBe('#1683ff');
    expect(decls.find(d => d.name === '--surface-app')!.value).toBe('var(--shade-neutral-50)');
  });

  it('handles multi-line values', () => {
    const css = `:root {\n  --shadow-modal: 0px 8px 8px 0px\n    rgba(64,71,81,0.16);\n  --after: 1px;\n}`;
    const decls = scanDecls(css);
    expect(decls[0].name).toBe('--shadow-modal');
    expect(decls[0].value).toContain('rgba(64,71,81,0.16)');
    expect(decls[1].name).toBe('--after');
  });
});

describe('planArrayRename + renameTokensInText', () => {
  it('renames members exactly — sibling arrays with a shared prefix are untouched', () => {
    const names = declOrder(CSS);
    const plan = planArrayRename(names, '--shade-neutral', '--shade-gray');
    expect([...plan.keys()]).toEqual(['--shade-neutral-50', '--shade-neutral-100']);
    expect(plan.get('--shade-neutral-50')).toBe('--shade-gray-50');

    const out = renameTokensInText(CSS, plan);
    expect(out).toContain('--shade-gray-50: #f0f0f0;');
    expect(out).toContain('--shade-neutral-alt-50: #ffeeee;');  // untouched
    expect(out).toContain('--surface-app: var(--shade-gray-50);');   // ref updated
    expect(out).toContain('--surface-app: var(--shade-gray-100);');  // dark ref updated
    expect(out).not.toContain('--shade-neutral-50');
  });

  it('does not rename longer names sharing the prefix as substring', () => {
    const css = `:root {\n  --spacing: 4px;\n  --spacing2-4: 4px;\n  --pad: var(--spacing);\n}`;
    const plan = planArrayRename(declOrder(css), '--spacing', '--gap');
    const out = renameTokensInText(css, plan);
    expect(out).toContain('--gap: 4px;');
    expect(out).toContain('--spacing2-4: 4px;');
    expect(out).toContain('var(--gap)');
  });

  it('preserves var() fallbacks', () => {
    const css = `:root {\n  --a-1: 1px;\n  --b: var(--a-1, 2px);\n}`;
    const out = renameTokensInText(css, planArrayRename(declOrder(css), '--a', '--z'));
    expect(out).toContain('var(--z-1, 2px)');
  });
});

describe('permuteDecls (slot permutation)', () => {
  it('reorders declarations while keeping comments and blanks in place', () => {
    const out = permuteDecls(CSS, ['--spacing-5', '--spacing-2', '--spacing-3']);
    const order = declOrder(out);
    expect(order.slice(1, 4)).toEqual(['--spacing-5', '--spacing-2', '--spacing-3']);
    // Comment stays exactly where it was (line before the first spacing slot)
    const lines = out.split('\n');
    const commentIdx = lines.findIndex(l => l.includes('Fibonacci'));
    expect(lines[commentIdx + 1]).toContain('--spacing-5');
  });

  it('is a no-op when order already matches', () => {
    expect(permuteDecls(CSS, ['--spacing-2', '--spacing-3', '--spacing-5'])).toBe(CSS);
  });

  it('ignores names that do not exist', () => {
    const out = permuteDecls(CSS, ['--spacing-5', '--nope', '--spacing-2', '--spacing-3']);
    expect(declOrder(out).slice(1, 4)).toEqual(['--spacing-5', '--spacing-2', '--spacing-3']);
  });

  it('round-trips: applying the original order restores the file', () => {
    const shuffled = permuteDecls(CSS, ['--spacing-5', '--spacing-3', '--spacing-2']);
    const restored = permuteDecls(shuffled, ['--spacing-2', '--spacing-3', '--spacing-5']);
    expect(restored).toBe(CSS);
  });
});

describe('moveArray', () => {
  it('moves a whole array before another', () => {
    const out = moveArray(CSS, '--shade-neutral', '--spacing', 'before');
    const order = declOrder(out).filter(n => n.startsWith('--spacing') || (n.startsWith('--shade-neutral') && !n.includes('alt')));
    expect(order).toEqual([
      '--shade-neutral-50', '--shade-neutral-100',
      '--spacing-2', '--spacing-3', '--spacing-5',
    ]);
  });
});

describe('insertDecls', () => {
  it('inserts after an anchor with matching indent', () => {
    const out = insertDecls(CSS, [{ name: '--spacing-8', value: '8px' }], { anchorName: '--spacing-5' });
    const lines = out.split('\n');
    const i = lines.findIndex(l => l.includes('--spacing-5'));
    expect(lines[i + 1]).toBe('  --spacing-8: 8px;');
  });

  it('appends at end of :root when no anchor', () => {
    const out = insertDecls(CSS, [{ name: '--new-token', value: 'red' }]);
    const rootDecls = scanDecls(out).filter(d => d.selector === ':root');
    expect(rootDecls[rootDecls.length - 1].name).toBe('--new-token');
  });

  it('creates the selector block when missing', () => {
    const out = insertDecls('', [{ name: '--a', value: '1px' }]);
    expect(scanDecls(out)).toHaveLength(1);
    expect(out).toContain(':root {');
  });
});

describe('removeDecls', () => {
  it('removes full declaration ranges', () => {
    const out = removeDecls(CSS, ['--spacing-3']);
    expect(out).not.toContain('--spacing-3');
    expect(declOrder(out)).toContain('--spacing-2');
  });
});

describe('scaffoldStylesheet', () => {
  it('produces a parseable stylesheet with seeds and a dark block', () => {
    const out = scaffoldStylesheet('Acme DS', [
      { name: 'seed-primary', value: '#1683ff' },
      { name: 'spacing-8', value: '8px' },
    ]);
    const decls = scanDecls(out);
    expect(decls.map(d => d.name)).toEqual(['--seed-primary', '--spacing-8']);
    expect(out).toContain('[data-theme="dark"]');
    expect(out).toContain('Acme DS');
  });

  it('has no comment at all with comments off (stealth mode), and the same tokens', () => {
    const seeds = [{ name: 'seed-primary', value: '#1683ff' }];
    const out = scaffoldStylesheet('Acme DS', seeds, { comments: false });
    expect(out).not.toMatch(/\/\*|var\(anvas/);
    expect(out.startsWith(':root {')).toBe(true);
    expect(scanDecls(out).map(d => d.name)).toEqual(['--seed-primary']);
  });
});

describe('insertSet', () => {
  const set = [{ name: '--teal-100', value: '#e0ffff' }, { name: '--teal-200', value: '#b0eeee' }];

  it('names the set in a comment above it', () => {
    const out = insertSet(':root {\n  --a: 1px;\n}\n', 'teal', set, { comments: true });
    expect(out).toBe(':root {\n  --a: 1px;\n\n  /* ── teal — generated by var(anvas ── */\n  --teal-100: #e0ffff;\n  --teal-200: #b0eeee;\n}\n');
  });

  it('writes the declarations alone with comments off, and leaves the comments that are there', () => {
    const out = insertSet(':root {\n  /* mine */\n  --a: 1px;\n}\n', 'teal', set, { comments: false });
    expect(out).toBe(':root {\n  /* mine */\n  --a: 1px;\n  --teal-100: #e0ffff;\n  --teal-200: #b0eeee;\n}\n');
  });
});

// ── setDeclValues (regenerate shades) ───────────────────────────────────────

describe('setDeclValues', () => {
  const RAMP = `/* header */
:root {
  /* ── shade-brand ── */
  --shade-brand-50: #b6d4fb;
  --shade-brand-500: #006eff;   /* seed */
  --shade-brand-950: #000b1a;

  --unrelated: 8px;
}
`;

  /** Lines that differ between two versions. */
  function changed(before: string, after: string): number {
    const b = before.split('\n');
    const a = after.split('\n');
    let n = 0;
    for (let i = 0; i < Math.max(b.length, a.length); i++) { if (b[i] !== a[i]) n++; }
    return n;
  }

  it('replaces the values it is given', () => {
    const out = setDeclValues(RAMP, new Map([
      ['--shade-brand-50', '#ffffff'],
      ['--shade-brand-950', '#000000'],
    ]));
    expect(out).toContain('--shade-brand-50: #ffffff;');
    expect(out).toContain('--shade-brand-950: #000000;');
  });

  it('changes only the lines it targets', () => {
    const out = setDeclValues(RAMP, new Map([['--shade-brand-50', '#ffffff']]));
    expect(changed(RAMP, out)).toBe(1);
  });

  it('leaves comments and unrelated declarations alone', () => {
    const out = setDeclValues(RAMP, new Map([['--shade-brand-500', '#123456']]));
    expect(out).toContain('/* header */');
    expect(out).toContain('/* ── shade-brand ── */');
    expect(out).toContain('--unrelated: 8px;');
  });

  it('preserves a trailing comment after the semicolon', () => {
    const out = setDeclValues(RAMP, new Map([['--shade-brand-500', '#123456']]));
    expect(out).toContain('--shade-brand-500: #123456;   /* seed */');
  });

  it('preserves indentation', () => {
    const out = setDeclValues(RAMP, new Map([['--shade-brand-50', '#ffffff']]));
    expect(out.split('\n').find(l => l.includes('--shade-brand-50'))).toBe('  --shade-brand-50: #ffffff;');
  });

  it('is a no-op for names not present', () => {
    expect(setDeclValues(RAMP, new Map([['--nope', '#fff']]))).toBe(RAMP);
  });

  it('is a no-op for an empty map', () => {
    expect(setDeclValues(RAMP, new Map())).toBe(RAMP);
  });

  it('does not rewrite a var() reference to the token', () => {
    const withRef = `:root {\n  --a: #111;\n  --b: var(--a);\n}\n`;
    const out = setDeclValues(withRef, new Map([['--a', '#222']]));
    expect(out).toContain('--a: #222;');
    expect(out).toContain('--b: var(--a);');
  });

  it('collapses a multi-line value onto one line', () => {
    const multi = `:root {\n  --shadow:\n    0 1px 2px\n    rgba(0,0,0,0.1);\n  --after: 1px;\n}\n`;
    const out = setDeclValues(multi, new Map([['--shadow', '0 0 0 #000']]));
    expect(out).toContain('  --shadow: 0 0 0 #000;');
    expect(out).toContain('  --after: 1px;');
    expect(out).not.toContain('rgba(0,0,0,0.1)');
  });

  it('updates several declarations without offsetting each other', () => {
    const out = setDeclValues(RAMP, new Map([
      ['--shade-brand-50', '#aaaaaa'],
      ['--shade-brand-500', '#bbbbbb'],
      ['--shade-brand-950', '#cccccc'],
    ]));
    expect(out).toContain('--shade-brand-50: #aaaaaa;');
    expect(out).toContain('--shade-brand-500: #bbbbbb;');
    expect(out).toContain('--shade-brand-950: #cccccc;');
    expect(changed(RAMP, out)).toBe(3);
  });

  it('updates every declaration of a name, including a themed override', () => {
    const themed = `:root {\n  --a: #fff;\n}\n[data-theme="dark"] {\n  --a: #000;\n}\n`;
    const out = setDeclValues(themed, new Map([['--a', '#123456']]));
    expect(out.match(/--a: #123456;/g)).toHaveLength(2);
  });
});
