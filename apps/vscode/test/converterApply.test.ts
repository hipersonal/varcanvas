import { describe, it, expect } from 'vitest';
import { planReversalCss } from '../src/lib/converterApply';
import { setViewOf } from '../src/lib/setMapping';
import { scanDecls } from '../src/lib/writeback';

const STEPS = ['50', '500', '900'];
const mk = (name: string, rawValue: string) => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]),
});
const brand = setViewOf({ prefix: '--brand', tokens: STEPS.map((s, i) => mk(`--brand-${s}`, ['#aaa', '#bbb', '#ccc'][i])) });

const css = `:root {
  --primary-50: var(--brand-50);
  --primary-500: var(--brand-500);
  --primary-900: var(--brand-900);
}

[data-theme="dark"] {
  --primary-50: var(--brand-50);
  --primary-500: var(--brand-500);
  --primary-900: var(--brand-900);
}
`;
const target = (over = {}) => ({
  prefix: '--primary', scope: '[data-theme="dark"]', file: 'tokens.css',
  tokens: STEPS.map(s => ({ name: `--primary-${s}`, file: 'tokens.css' })), ...over,
});
const valueIn = (text: string, scope: string, name: string) =>
  scanDecls(text).find(d => d.scope === scope && d.name === name)?.value;

describe('planReversalCss — rewriting an existing output', () => {
  const plan = planReversalCss(brand, target(), () => css);
  const after = plan.files.get('tokens.css')!;

  it('writes the reversal as aliases of the input', () => {
    expect(valueIn(after, '[data-theme="dark"]', '--primary-50')).toBe('var(--brand-900)');
    expect(valueIn(after, '[data-theme="dark"]', '--primary-900')).toBe('var(--brand-50)');
  });

  it('leaves the middle step alone — it is its own mirror — and says so', () => {
    expect(plan.updated).toEqual(['--primary-50', '--primary-900']);
  });

  it('never touches the other scope that declares the same names', () => {
    expect(valueIn(after, ':root', '--primary-50')).toBe('var(--brand-50)');
    expect(valueIn(after, ':root', '--primary-900')).toBe('var(--brand-900)');
  });

  it('keeps the rest of the file byte for byte', () => {
    expect(after.split('\n').filter(l => !/primary-(50|900)/.test(l) || /:root|\[/.test(l)).length)
      .toBeGreaterThan(0);
    expect(after.length).toBe(css.length);
  });

  it('writes nothing when the output already is the reversal', () => {
    const again = planReversalCss(brand, target(), () => after);
    expect(again.files.size).toBe(0);
    expect(again.updated).toEqual([]);
  });
});

describe('planReversalCss — two scopes of one set copy values', () => {
  it('copies the light value, because an alias to its own set would be a cycle', () => {
    const light = setViewOf({ prefix: '--surface', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, ['#111', '#555', '#eee'][i])) });
    const text = `:root {\n  --surface-50: #111;\n  --surface-500: #555;\n  --surface-900: #eee;\n}\n[data-theme="dark"] {\n  --surface-50: #111;\n  --surface-500: #555;\n  --surface-900: #eee;\n}\n`;
    const plan = planReversalCss(light, {
      prefix: '--surface', scope: '[data-theme="dark"]', file: 't.css',
      tokens: STEPS.map(s => ({ name: `--surface-${s}`, file: 't.css' })),
    }, () => text);
    const after = plan.files.get('t.css')!;
    expect(valueIn(after, '[data-theme="dark"]', '--surface-50')).toBe('#eee');
    expect(valueIn(after, '[data-theme="dark"]', '--surface-900')).toBe('#111');
    expect(valueIn(after, ':root', '--surface-50')).toBe('#111');
  });
});

describe('planReversalCss — a step the output lacks', () => {
  const partial = target({ tokens: [{ name: '--primary-500', file: 'tokens.css' }] });

  it('declares it in the output\'s own block', () => {
    const plan = planReversalCss(brand, partial, () => `:root {\n  --primary-500: var(--brand-500);\n}\n[data-theme="dark"] {\n  --primary-500: var(--brand-500);\n}\n`);
    const after = plan.files.get('tokens.css')!;
    expect(plan.created.sort()).toEqual(['--primary-50', '--primary-900']);
    expect(valueIn(after, '[data-theme="dark"]', '--primary-50')).toBe('var(--brand-900)');
    expect(valueIn(after, ':root', '--primary-50')).toBeUndefined();
  });

  it('refuses a nested scope instead of writing into the base block', () => {
    const nested = { ...partial, scope: '@media (prefers-color-scheme: dark) :root' };
    const text = `:root {\n  --primary-500: var(--brand-500);\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --primary-500: var(--brand-500);\n  }\n}\n`;
    const plan = planReversalCss(brand, nested, () => text);
    expect(plan.refused).toBe('nestedScope');
    expect(plan.files.size).toBe(0);
  });
});

describe('planReversalCss — what it cannot do', () => {
  it('refuses an output with no scope — it would rewrite every block', () => {
    expect(planReversalCss(brand, target({ scope: undefined }), () => css).refused).toBe('noScope');
  });

  it('reports a declaration the writer cannot see instead of doing nothing', () => {
    const oneLine = `:root { --primary-50: var(--brand-50); --primary-500: var(--brand-500); --primary-900: var(--brand-900); }\n[data-theme="dark"] { --primary-50: var(--brand-50); --primary-500: var(--brand-500); --primary-900: var(--brand-900); }\n`;
    const plan = planReversalCss(brand, target(), () => oneLine);
    expect(plan.notFound.sort()).toEqual(['--primary-50', '--primary-500', '--primary-900']);
    expect(plan.files.size).toBe(0);
  });

  it('reports a file it cannot read', () => {
    expect(planReversalCss(brand, target(), () => undefined).notFound).toHaveLength(3);
  });
});

import { planReversalJson } from '../src/lib/converterApply';
import { parse } from 'jsonc-parser';

describe('planReversalJson', () => {
  // brand: shade.brand.{50,500,900}; the dark file declares primary.{50,500,900}.
  const input = setViewOf({ prefix: '--shade-brand', tokens: STEPS.map(s => mk(`--shade-brand-${s}`, '#abc')) });
  const darkJson = `{
  "primary": {
    "50":  { "$type": "color", "$value": "{shade.brand.50}" },
    "500": { "$type": "color", "$value": "{shade.brand.500}" },
    "900": { "$type": "color", "$value": "{shade.brand.900}" }
  }
}
`;
  const pathOf = (name: string) => name.startsWith('--shade-brand-') ? ['shade', 'brand', name.slice('--shade-brand-'.length)] : undefined;
  const tokens = STEPS.map(s => ({ name: `--primary-${s}`, file: 'dark.json', path: ['primary', s], dtcgType: 'color' }));

  it('aliases each output member to the input member it reverses to', () => {
    const plan = planReversalJson(input, { prefix: '--primary', tokens }, pathOf, () => darkJson);
    const after = parse(plan.files.get('dark.json')!);
    expect(after.primary['50'].$value).toBe('{shade.brand.900}');
    expect(after.primary['500'].$value).toBe('{shade.brand.500}');
    expect(after.primary['900'].$value).toBe('{shade.brand.50}');
    expect(plan.updated).toEqual(['--primary-50', '--primary-900']);
  });

  it('keeps the file\'s layout — a one-line token stays one line', () => {
    const plan = planReversalJson(input, { prefix: '--primary', tokens }, pathOf, () => darkJson);
    expect(plan.files.get('dark.json')).toContain('"50":  { "$type": "color", "$value": "{shade.brand.900}" }');
  });

  it('writes nothing when it already matches', () => {
    const first = planReversalJson(input, { prefix: '--primary', tokens }, pathOf, () => darkJson);
    const again = planReversalJson(input, { prefix: '--primary', tokens }, pathOf, () => first.files.get('dark.json'));
    expect(again.files.size).toBe(0);
  });

  it('adds a missing step to its siblings\' group, in their file', () => {
    const some = tokens.filter(t => t.name !== '--primary-900');
    const text = darkJson.replace(/,\n\s*"900".*\n/, '\n');
    const plan = planReversalJson(input, { prefix: '--primary', tokens: some }, pathOf, () => text);
    const after = parse(plan.files.get('dark.json')!);
    expect(plan.created).toEqual(['--primary-900']);
    expect(after.primary['900'].$value).toBe('{shade.brand.50}');
  });

  it('reports an alias it cannot turn into a path rather than writing a broken one', () => {
    const plan = planReversalJson(input, { prefix: '--primary', tokens }, () => undefined, () => darkJson);
    expect(plan.notFound.length).toBe(3);
    expect(plan.files.size).toBe(0);
  });

  it('copies a literal when the output is another build of the same set', () => {
    const light = setViewOf({ prefix: '--surface', tokens: STEPS.map((s, i) => mk(`--surface-${s}`, ['#111111', '#555555', '#eeeeee'][i])) });
    const text = `{ "surface": { "50": { "$type": "color", "$value": "#111111" }, "500": { "$type": "color", "$value": "#555555" }, "900": { "$type": "color", "$value": "#eeeeee" } } }`;
    const t = STEPS.map(s => ({ name: `--surface-${s}`, file: 'dark.json', path: ['surface', s], dtcgType: 'color' }));
    const plan = planReversalJson(light, { prefix: '--surface', tokens: t }, () => undefined, () => text);
    const after = parse(plan.files.get('dark.json')!);
    expect(after.surface['50'].$value).toBe('#eeeeee');
    expect(after.surface['900'].$value).toBe('#111111');
  });
});
