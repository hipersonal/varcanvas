// SD-backed DTCG reader — run against the real design-system/ fixture, which
// mirrors the shape of a Style Dictionary project (primitives + semantic +
// a dark theme built from an include set).
import { describe, it, expect, beforeAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  readTokensViaSd,
  stringifyTokenValue,
  mapDtcgTypeToCategory,
  collectRefPaths,
  rawValueWithRefs,
  type JsonTokenEntry,
} from '../src/lib/sdReader';
import { scanSdConfig } from '../src/lib/sdConfigScan';
import { computeLevels, computeTypes, detectCollections, type TokenEntry } from '../src/tokenParser';
import { initColor } from '../src/color';

const REPO = path.resolve(__dirname, '..', '..', '..');

// ── Value stringification ──────────────────────────────────────────────────

describe('stringifyTokenValue', () => {
  it('does not throw on a numeric $value', () => {
    // {"$type":"number","$value":700} — the regression that used to blow up on
    // `'colorSpace' in 700`.
    expect(() => stringifyTokenValue(700, 'number')).not.toThrow();
    expect(stringifyTokenValue(700, 'number')).toBe('700');
  });

  it('handles booleans, null and undefined without throwing', () => {
    expect(stringifyTokenValue(true, 'boolean')).toBe('true');
    expect(stringifyTokenValue(null)).toBe('');
    expect(stringifyTokenValue(undefined)).toBe('');
  });

  it('prefers the hex field of a DTCG colour object', () => {
    expect(stringifyTokenValue(
      { colorSpace: 'srgb', components: [1, 0, 0], alpha: 1, hex: '#ff0000' }, 'color',
    )).toBe('#ff0000');
  });

  it('renders the dimension object form', () => {
    expect(stringifyTokenValue({ value: 16, unit: 'px' }, 'dimension')).toBe('16px');
  });

  it('renders a cubicBezier array as a CSS function', () => {
    expect(stringifyTokenValue([0.4, 0, 0.2, 1], 'cubicBezier')).toBe('cubic-bezier(0.4, 0, 0.2, 1)');
  });

  it('joins a fontFamily stack', () => {
    expect(stringifyTokenValue(['Inter', 'sans-serif'], 'fontFamily')).toBe('Inter, sans-serif');
  });

  it('renders a shadow object in CSS order', () => {
    expect(stringifyTokenValue(
      { offsetX: '0px', offsetY: '8px', blur: '8px', spread: '0px', color: '#00000029' }, 'shadow',
    )).toBe('0px 8px 8px 0px #00000029');
  });

  it('keeps the inset keyword on an inset shadow', () => {
    expect(stringifyTokenValue(
      { inset: true, offsetX: '0px', offsetY: '-2px', blur: '4px', spread: '0px', color: '#0003' }, 'shadow',
    )).toBe('inset 0px -2px 4px 0px #0003');
  });

  it('renders a multi-part shadow array', () => {
    expect(stringifyTokenValue([
      { offsetX: '0px', offsetY: '1px', blur: '2px', spread: '0px', color: '#0001' },
      { offsetX: '0px', offsetY: '2px', blur: '4px', spread: '0px', color: '#0002' },
    ], 'shadow')).toBe('0px 1px 2px 0px #0001, 0px 2px 4px 0px #0002');
  });

  it('renders border and transition composites', () => {
    expect(stringifyTokenValue({ width: '1px', style: 'solid', color: '#ccc' }, 'border'))
      .toBe('1px solid #ccc');
    expect(stringifyTokenValue({ duration: '200ms', timingFunction: [0.4, 0, 0.2, 1], delay: '0ms' }, 'transition'))
      .toBe('200ms cubic-bezier(0.4, 0, 0.2, 1) 0ms');
  });

  it('renders a typography composite', () => {
    expect(stringifyTokenValue(
      { fontFamily: ['Inter'], fontSize: '16px', fontWeight: 500, lineHeight: '24px' }, 'typography',
    )).toBe('500 16px/24px Inter');
  });

  // VAR-174: JSON stores text bare; the canvas edits CSS, where text is quoted.
  it('quotes a string token so the canvas reads it as text content', () => {
    expect(stringifyTokenValue('Save changes', 'string')).toBe('"Save changes"');
    expect(stringifyTokenValue('say "hi"', 'string')).toBe('"say \\"hi\\""');
  });

  it('leaves a string token\'s alias bare — it is a reference, not text', () => {
    expect(stringifyTokenValue('var(--btn-label)', 'string')).toBe('var(--btn-label)');
  });

  it('does not quote other types', () => {
    expect(stringifyTokenValue('16px', 'dimension')).toBe('16px');
    expect(stringifyTokenValue('pointer')).toBe('pointer');
  });

  it('falls back to JSON for a shape it does not recognise', () => {
    expect(stringifyTokenValue({ wat: 1 }, 'string')).toBe('{"wat":1}');
  });
});

// ── Type mapping ───────────────────────────────────────────────────────────

describe('mapDtcgTypeToCategory', () => {
  it('maps the unambiguous DTCG types', () => {
    expect(mapDtcgTypeToCategory('color')).toBe('color');
    expect(mapDtcgTypeToCategory('gradient')).toBe('color');
    expect(mapDtcgTypeToCategory('dimension')).toBe('spacing');
    expect(mapDtcgTypeToCategory('fontFamily')).toBe('text');
    expect(mapDtcgTypeToCategory('typography')).toBe('text');
  });

  it('defers ambiguous types to the name/value heuristic', () => {
    for (const t of ['number', 'string', 'boolean', 'duration', 'cubicBezier', 'shadow']) {
      expect(mapDtcgTypeToCategory(t)).toBeUndefined();
    }
    expect(mapDtcgTypeToCategory(undefined)).toBeUndefined();
  });
});

// ── Reference collection ───────────────────────────────────────────────────

describe('collectRefPaths', () => {
  it('finds a whole-value alias', () => {
    expect(collectRefPaths('{shade-neutral.25}')).toEqual(['shade-neutral.25']);
  });

  it('finds refs embedded in a longer value', () => {
    expect(collectRefPaths('{spacing.2} {spacing.4}')).toEqual(['spacing.2', 'spacing.4']);
  });

  it('finds refs nested inside a composite object', () => {
    expect(collectRefPaths({ offsetY: '{spacing.1}', color: '{colour.shadow}' }))
      .toEqual(['spacing.1', 'colour.shadow']);
  });

  it('returns nothing for a literal', () => {
    expect(collectRefPaths('#ff0000')).toEqual([]);
  });
});

describe('rawValueWithRefs', () => {
  const map = new Map([['shade-neutral.25', '--shade-neutral-25'], ['spacing.2', '--spacing-2']]);

  it('rewrites an alias into var() rather than resolving it', () => {
    expect(rawValueWithRefs('{shade-neutral.25}', '#fafafa', 'color', map))
      .toBe('var(--shade-neutral-25)');
  });

  it('rewrites every alias in a composite string value', () => {
    expect(rawValueWithRefs('{spacing.2} {spacing.2}', '8px 8px', 'dimension', map))
      .toBe('var(--spacing-2) var(--spacing-2)');
  });

  it('leaves an unresolvable alias alone instead of dropping it', () => {
    expect(rawValueWithRefs('{nope.missing}', '', 'color', map)).toBe('{nope.missing}');
  });

  it('uses the transformed value when there is no alias', () => {
    expect(rawValueWithRefs('#fafafa', '#fafafa', 'color', map)).toBe('#fafafa');
  });

  it('keeps an alias inside a composite object as var() (VAR-160)', () => {
    const original = { color: '{shade-neutral.25}', offsetX: '0px', offsetY: '{spacing.2}', blur: '4px', spread: '0px' };
    const resolved = '0px 8px 4px 0px #fafafa';
    expect(rawValueWithRefs(original, resolved, 'shadow', map))
      .toBe('0px var(--spacing-2) 4px 0px var(--shade-neutral-25)');
  });
});

// ── End-to-end against design-system/ ──────────────────────────────────────

describe('readTokensViaSd — design-system fixture', () => {
  let tokens: JsonTokenEntry[];
  let byName: Map<string, JsonTokenEntry[]>;
  let diagnostics: string[];
  let themes: string[];

  beforeAll(async () => {
    await initColor();
    const configPath = path.join(REPO, 'design-system', 'build-tokens.mjs');
    const builds = scanSdConfig(fs.readFileSync(configPath, 'utf8'), path.dirname(configPath));
    const result = await readTokensViaSd(builds, { workspaceRoot: REPO });
    tokens = result.tokens;
    diagnostics = result.diagnostics;
    themes = result.themes;
    byName = new Map();
    for (const t of tokens) {
      const list = byName.get(t.name) ?? [];
      list.push(t);
      byName.set(t.name, list);
    }
  });

  it('reads tokens from JSON with no diagnostics', () => {
    expect(diagnostics).toEqual([]);
    expect(tokens.length).toBeGreaterThan(200);
  });

  it('exposes both builds as themes', () => {
    expect(themes).toEqual(['light', 'dark']);
  });

  it('keeps the path intact for a name with a hyphenated leaf segment', () => {
    // The regression: splitting --font-h1-line-height on '-' gives four
    // segments; the real path has three.
    const t = byName.get('--font-h1-line-height')?.[0];
    expect(t).toBeDefined();
    expect(t!.jsonPath).toEqual(['font', 'h1', 'line-height']);
  });

  it('reads a numeric $value token without dropping or crashing on it', () => {
    const t = byName.get('--font-h1-weight')?.[0];
    expect(t).toBeDefined();
    // Declared fontWeight since VAR-159's migration; still a numeric $value.
    expect(t!.dtcgType).toBe('fontWeight');
    expect(t!.rawValue).toBe('700');
  });

  it('resolves a cross-file alias to a var() reference', () => {
    // surface.json aliases {shade-neutral.50}, declared in primitives/shade-sets.json.
    const t = byName.get('--surface-app')?.find(x => x.theme === 'light');
    expect(t).toBeDefined();
    expect(t!.rawValue).toBe('var(--shade-neutral-50)');
    expect(t!.refs).toEqual(['--shade-neutral-50']);
  });

  it('keeps every token, including ones with no tokenflow cssName extension', () => {
    // No file in design-system/ carries net.lonko.tokenflow.cssName, so under
    // the old loader this would have been zero.
    expect(byName.has('--shade-brand-500')).toBe(true);
    expect(byName.has('--shadow-modal')).toBe(true);
  });

  it('records workspace-relative provenance per token', () => {
    const t = byName.get('--shade-brand-500')![0];
    expect(t.jsonFile).toBe('design-system/tokens/primitives/shade-sets.json');
    expect(t.file).toBe(t.jsonFile);
  });

  it('separates light and dark declarations of the same custom property', () => {
    const surface = byName.get('--surface-app')!;
    expect(surface.map(t => t.theme).sort()).toEqual(['dark', 'light']);
    const dark = surface.find(t => t.theme === 'dark')!;
    expect(dark.rawValue).toBe('var(--shade-neutral-900)');
    expect(dark.jsonFile).toBe('design-system/tokens/themes/dark.json');
  });

  it('emits only source tokens for the dark build, not its include set', () => {
    const darkFiles = new Set(tokens.filter(t => t.theme === 'dark').map(t => t.jsonFile));
    expect([...darkFiles]).toEqual(['design-system/tokens/themes/dark.json']);
  });

  it('marks scalar values editable', () => {
    expect(byName.get('--shade-brand-500')![0].editable).toBe(true);
  });

  it('reads the migrated shadow tokens as editable DTCG shadows (VAR-160)', () => {
    const toolbar = byName.get('--shadow-toolbar')!.find(t => t.theme === 'light')!;
    expect(toolbar.dtcgType).toBe('shadow');
    expect(toolbar.editable).toBe(true);
    expect(toolbar.rawValue).toBe('0px 2px 3px 0px rgba(0,0,0,0.3), 0px 6px 10px 4px rgba(0,0,0,0.15)');
    const inset = byName.get('--shadow-button-elevation1')!.find(t => t.theme === 'light')!;
    expect(inset.rawValue).toBe('inset 0px -2px 4px 0px rgba(0,0,0,0.17)');
  });

  it('resolves themed tokens against the base build, not in isolation', () => {
    // A theme file overrides a handful of tokens and inherits the rest. Resolved
    // on its own, every dark token looks like a primitive because the primitive
    // it aliases is not in its own source set — so levels are computed with the
    // base build layered underneath, which is what buildJsonTokenGraph does.
    const base = tokens.filter(t => t.theme === 'light');
    const dark = tokens.filter(t => t.theme === 'dark');

    const isolated = new Map<string, TokenEntry>(dark.map(t => [t.name, { ...t }]));
    computeLevels(isolated);
    expect(isolated.get('--surface-app')!.level).toBe(1);   // dangling ref reads as level 0 + 1

    const layered = new Map<string, TokenEntry>();
    for (const t of base) { layered.set(t.name, { ...t }); }
    for (const t of dark) { layered.set(t.name, { ...t }); }
    computeLevels(layered);
    computeTypes(layered);

    // --shade-neutral-900 is a literal in the primitives the dark build includes.
    expect(layered.get('--shade-neutral-900')!.level).toBe(0);
    expect(layered.get('--surface-app')!.level).toBe(1);
    expect(layered.get('--surface-app')!.type).toBe('color');
  });

  it('feeds the existing graph pipeline unchanged', () => {
    const light = tokens.filter(t => t.theme === 'light');
    const map = new Map<string, TokenEntry>(light.map(t => [t.name, t]));
    computeLevels(map);
    computeTypes(map);

    expect(map.get('--shade-brand-500')!.level).toBe(0);   // literal hex
    expect(map.get('--surface-app')!.level).toBe(1);       // aliases a primitive
    expect(map.get('--shade-brand-500')!.type).toBe('color');

    const collections = detectCollections(map);
    const brand = collections.find(c => c.id === '--shade-brand');
    expect(brand).toBeDefined();
    expect(brand!.tokens.length).toBeGreaterThanOrEqual(3);
  });
});

// ── cssName override — legacy namespace fallback ────────────────────────────

describe('cssNameOverride (via readTokensViaSd)', () => {
  it('resolves a cssName tagged under the legacy net.lonko.tokenflow namespace', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'varcanvas-sdreader-legacy-ns-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'fixture.json'),
        JSON.stringify({
          fixture: {
            example: {
              $type: 'color',
              $value: '#123456',
              $extensions: { 'net.lonko.tokenflow': { cssName: '--legacy-override-name' } },
            },
          },
        }),
      );
      const r = await readTokensViaSd(
        [{ id: 'legacy', source: [path.join(dir, '*.json')], include: [] }],
        { workspaceRoot: REPO },
      );
      expect(r.diagnostics).toEqual([]);
      expect(r.tokens.map(t => t.name)).toContain('--legacy-override-name');
      expect(r.tokens.map(t => t.name)).not.toContain('--fixture-example');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ── Failure handling ───────────────────────────────────────────────────────

describe('readTokensViaSd — failure handling', () => {
  it('reports rather than throws when there are no builds', async () => {
    const r = await readTokensViaSd([], { workspaceRoot: REPO });
    expect(r.tokens).toEqual([]);
    expect(r.diagnostics[0]).toMatch(/No token sources/);
  });

  it('reports rather than throws when a glob matches nothing', async () => {
    const r = await readTokensViaSd(
      [{ id: 'ghost', source: [path.join(REPO, 'no/such/dir/**/*.json')], include: [] }],
      { workspaceRoot: REPO },
    );
    expect(r.tokens).toEqual([]);
    expect(r.diagnostics.length).toBeGreaterThan(0);
  });

  it('keeps good builds when one build fails', async () => {
    const configPath = path.join(REPO, 'design-system', 'build-tokens.mjs');
    const builds = scanSdConfig(fs.readFileSync(configPath, 'utf8'), path.dirname(configPath));
    const r = await readTokensViaSd(
      [...builds, { id: 'broken', source: [path.join(REPO, 'no/such/**/*.json')], include: [] }],
      { workspaceRoot: REPO },
    );
    expect(r.tokens.length).toBeGreaterThan(200);
    expect(r.themes).toContain('broken');
  });
});
