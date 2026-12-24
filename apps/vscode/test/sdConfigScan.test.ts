// Static (non-executing) Style Dictionary config scan.
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  scanSdConfig,
  collectBindings,
  collectTransformGroups,
  deriveBuildId,
  globsFromTokenFiles,
  looksLikeTokenFile,
  resolveBuilds,
  FALLBACK_TRANSFORMS,
  type SdBuild,
} from '../src/lib/sdConfigScan';
import { toPosix } from '../src/lib/paths';

const REPO = path.resolve(__dirname, '..', '..', '..');
// Globs use forward slashes on every OS.
const inRepo = (p: string) => toPosix(path.join(REPO, p));

// ── Binding folding ────────────────────────────────────────────────────────

describe('collectBindings', () => {
  it('folds resolve(__dirname, ...) into an absolute path', () => {
    const b = collectBindings(`const tokensDir = resolve(__dirname, 'tokens');`, '/ws/design-system');
    expect(b.get('tokensDir')).toBe('/ws/design-system/tokens');
  });

  it('folds a template literal against an earlier binding', () => {
    const src = `
      const tokensDir = resolve(__dirname, 'tokens');
      const glob = \`\${tokensDir}/primitives/**/*.json\`;
    `;
    const b = collectBindings(src, '/ws/ds');
    expect(b.get('glob')).toBe('/ws/ds/tokens/primitives/**/*.json');
  });

  it('collects an array binding for later `transforms: TRANSFORMS` aliasing', () => {
    const b = collectBindings(`const TRANSFORMS = ['attribute/cti', 'name/kebab'];`, '/ws');
    expect(b.get('TRANSFORMS')).toEqual(['attribute/cti', 'name/kebab']);
  });

  it('ignores declarations that appear inside strings or comments', () => {
    const src = `
      // const decoy = 'nope';
      const real = 'yes';
      const s = "const alsoDecoy = 'nope'";
    `;
    const b = collectBindings(src, '/ws');
    expect(b.has('decoy')).toBe(false);
    expect(b.has('alsoDecoy')).toBe(false);
    expect(b.get('real')).toBe('yes');
  });

  it('resolves path.resolve() and ../ segments', () => {
    const b = collectBindings(`const tmp = path.resolve(__dirname, '../.varcanvas-build');`, '/ws/ds');
    expect(b.get('tmp')).toBe('/ws/.varcanvas-build');
  });
});

// ── Real fixture: design-system/build-tokens.mjs ────────────────────────────

describe('scanSdConfig — local design-system/build-tokens.mjs', () => {
  const configPath = path.join(REPO, 'design-system', 'build-tokens.mjs');
  const text = fs.readFileSync(configPath, 'utf8');
  const builds = scanSdConfig(text, path.dirname(configPath));

  it('finds both StyleDictionary instances', () => {
    expect(builds).toHaveLength(2);
  });

  it('names the builds from their destinations', () => {
    expect(builds.map(b => b.id)).toEqual(['light', 'dark']);
  });

  it('folds ${tokensDir} template globs into absolute paths', () => {
    expect(builds[0].source).toEqual([
      inRepo('design-system/tokens/primitives/**/*.json'),
      inRepo('design-system/tokens/semantic/**/*.json'),
      inRepo('design-system/tokens/component/**/*.json'),
    ]);
  });

  it('separates the dark build source from its include set', () => {
    expect(builds[1].source).toEqual([inRepo('design-system/tokens/themes/dark.json')]);
    expect(builds[1].include).toEqual([
      inRepo('design-system/tokens/primitives/**/*.json'),
      inRepo('design-system/tokens/semantic/**/*.json'),
      inRepo('design-system/tokens/component/**/*.json'),
    ]);
  });

  it('inlines the config-registered `varcanvas-css` group as an explicit transform list', () => {
    // Style Dictionary has never heard of "varcanvas-css" — it is declared in
    // this same file under hooks.transformGroups, aliased to `TRANSFORMS`.
    expect(builds[0].transformGroup).toBeUndefined();
    expect(builds[0].transforms).toEqual([
      'attribute/cti', 'name/kebab', 'time/seconds', 'color/css', 'asset/url',
      'cubicBezier/css', 'strokeStyle/css/shorthand', 'border/css/shorthand',
      'shadow/css/shorthand', 'transition/css/shorthand',
    ]);
  });

  it('reads the selectors', () => {
    expect(builds[0].selector).toBe(':root');
    expect(builds[1].selector).toBe('[data-theme="dark"]');
  });
});

describe('collectTransformGroups', () => {
  it('resolves a group declared on a shared config object', () => {
    const src = `
      const TRANSFORMS = ['attribute/cti', 'name/kebab'];
      const shared = { hooks: { transformGroups: { 'app-css': TRANSFORMS } } };
    `;
    const groups = collectTransformGroups(src, collectBindings(src, '/ws'), '/ws');
    expect(groups.get('app-css')).toEqual(['attribute/cti', 'name/kebab']);
  });

  it('resolves an inline group array', () => {
    const src = `const c = { hooks: { transformGroups: { mine: ['name/kebab'] } } };`;
    const groups = collectTransformGroups(src, collectBindings(src, '/ws'), '/ws');
    expect(groups.get('mine')).toEqual(['name/kebab']);
  });

  it('leaves a built-in transformGroup name alone', () => {
    const src = `export default { source: ['t/**/*.json'], platforms: { css: { transformGroup: 'css' } } };`;
    expect(scanSdConfig(src, '/ws')[0].transformGroup).toBe('css');
  });
});

// ── Synthetic fixture matching the three-build target project ───────────────

const TARGET_CONFIG = `
import StyleDictionary from 'style-dictionary';
import { resolve, dirname } from 'path';

const tokensDir = resolve(__dirname, 'tokens');
const TRANSFORMS = ['attribute/cti', 'name/kebab', 'color/css', 'fontFamily/css', 'shadow/css/shorthand'];

const shared = { hooks: { transformGroups: { acme: TRANSFORMS } } };

const light = new StyleDictionary({
  source: [
    \`\${tokensDir}/primitive/**/*.json\`,
    \`\${tokensDir}/semantic/colour-light.json\`,
    \`\${tokensDir}/semantic/typography.json\`,
    \`\${tokensDir}/component/**/*.json\`,
  ],
  platforms: {
    css: {
      transforms: TRANSFORMS,
      prefix: 'acme',
      files: [{ destination: 'theme.light.css', format: 'css/variables',
                options: { selector: ':root', outputReferences: true } }],
    },
  },
});

const dark = new StyleDictionary({
  include: [\`\${tokensDir}/primitive/**/*.json\`],
  source: [\`\${tokensDir}/semantic/colour-dark.json\`],
  platforms: {
    css: {
      transforms: TRANSFORMS,
      files: [{ destination: 'theme.dark.css', format: 'css/variables',
                options: { selector: '.dark', outputReferences: true } }],
    },
  },
});

const highContrast = new StyleDictionary({
  source: [\`\${tokensDir}/semantic/colour-high-contrast.json\`],
  platforms: {
    css: {
      transforms: TRANSFORMS,
      files: [{ destination: 'theme.high-contrast.css', format: 'css/variables',
                options: { selector: '[data-theme="high-contrast"]' } }],
    },
  },
});
`;

describe('scanSdConfig — three-build target shape', () => {
  const builds = scanSdConfig(TARGET_CONFIG, '/ws/packages/ui');

  it('finds one build per StyleDictionary instance', () => {
    expect(builds).toHaveLength(3);
  });

  it('derives theme ids from dotted destinations', () => {
    expect(builds.map(b => b.id)).toEqual(['light', 'dark', 'high-contrast']);
  });

  it('resolves `transforms: TRANSFORMS` through the identifier alias', () => {
    expect(builds[0].transforms).toEqual([
      'attribute/cti', 'name/kebab', 'color/css', 'fontFamily/css', 'shadow/css/shorthand',
    ]);
  });

  it('reads the prefix where declared and leaves it unset elsewhere', () => {
    expect(builds[0].prefix).toBe('acme');
    expect(builds[1].prefix).toBeUndefined();
  });

  it('keeps the dark build reference-only include set out of source', () => {
    expect(builds[1].source).toEqual(['/ws/packages/ui/tokens/semantic/colour-dark.json']);
    expect(builds[1].include).toEqual(['/ws/packages/ui/tokens/primitive/**/*.json']);
  });

  it('does not mistake a selector containing brackets for a build boundary', () => {
    expect(builds[2].selector).toBe('[data-theme="high-contrast"]');
  });
});

// ── Windows paths ──────────────────────────────────────────────────────────

describe('scanSdConfig — Windows paths', () => {
  it('keeps one drive root when a binding already holds an absolute path', () => {
    const src = `
      const tokensDir = resolve(__dirname, 'tokens');
      const sd = new StyleDictionary({
        source: [\`\${tokensDir}/a/**/*.json\`, 'b.json', '../shared/c.json'],
      });
    `;
    expect(scanSdConfig(src, 'D:\\ws\\design-system')[0].source).toEqual([
      'D:/ws/design-system/tokens/a/**/*.json',
      'D:/ws/design-system/b.json',
      'D:/ws/shared/c.json',
    ]);
  });

  it('keeps the server and share of a network path', () => {
    const src = `export default { source: ['../t/*.json'] };`;
    expect(scanSdConfig(src, '\\\\server\\share\\ds')[0].source).toEqual(['//server/share/t/*.json']);
  });

  it('groups token files found by their Windows paths', () => {
    expect(globsFromTokenFiles(['c:\\ws\\tokens\\a\\x.json', 'c:\\ws\\tokens\\base.json']))
      .toEqual(['c:/ws/tokens/**/*.json']);
  });
});

// ── Declarative config ─────────────────────────────────────────────────────

describe('scanSdConfig — declarative export default', () => {
  it('reads a plain exported config object', () => {
    const src = `
      export default {
        source: ['tokens/**/*.json'],
        platforms: { css: { transformGroup: 'css', buildPath: 'build/',
                     files: [{ destination: 'vars.css', format: 'css/variables' }] } },
      };
    `;
    const builds = scanSdConfig(src, '/ws');
    expect(builds).toHaveLength(1);
    expect(builds[0].source).toEqual(['/ws/tokens/**/*.json']);
    expect(builds[0].transformGroup).toBe('css');
    expect(builds[0].id).toBe('vars');
  });

  it('returns nothing when no source or include can be folded', () => {
    expect(scanSdConfig('const x = 1;', '/ws')).toEqual([]);
  });

  it('drops globs whose template variables cannot be folded', () => {
    const src = `
      const light = new StyleDictionary({
        source: [\`\${process.env.DIR}/a.json\`, 'tokens/b.json'],
      });
    `;
    const builds = scanSdConfig(src, '/ws');
    expect(builds[0].source).toEqual(['/ws/tokens/b.json']);
  });
});

// ── Build id derivation ────────────────────────────────────────────────────

describe('deriveBuildId', () => {
  it('takes the last dotted segment of a destination', () => {
    expect(deriveBuildId('theme.high-contrast.css', undefined, 0)).toBe('high-contrast');
    expect(deriveBuildId('build/light.css', undefined, 0)).toBe('light');
  });

  it('maps :root to light and reads class and attribute selectors', () => {
    expect(deriveBuildId(undefined, ':root', 0)).toBe('light');
    expect(deriveBuildId(undefined, '.dark', 0)).toBe('dark');
    expect(deriveBuildId(undefined, '[data-theme="dark"]', 0)).toBe('dark');
  });

  it('falls back to a positional id', () => {
    expect(deriveBuildId(undefined, undefined, 2)).toBe('build3');
  });
});

// ── Fallback discovery ─────────────────────────────────────────────────────

describe('fallback discovery', () => {
  it('recognises DTCG and legacy SD-v3 token files', () => {
    expect(looksLikeTokenFile('{"a":{"$value":"#fff"}}')).toBe(true);
    expect(looksLikeTokenFile('{"a":{"value":"#fff"}}')).toBe(true);
    expect(looksLikeTokenFile('{"compilerOptions":{"strict":true}}')).toBe(false);
  });

  it('collapses nested token directories into one recursive glob', () => {
    expect(globsFromTokenFiles([
      '/ws/tokens/primitive/colour.json',
      '/ws/tokens/semantic/light.json',
      '/ws/tokens/base.json',
    ])).toEqual(['/ws/tokens/**/*.json']);
  });

  it('keeps sibling roots separate', () => {
    expect(globsFromTokenFiles(['/ws/a/x.json', '/ws/b/y.json']))
      .toEqual(['/ws/a/**/*.json', '/ws/b/**/*.json']);
  });
});

// ── Precedence ─────────────────────────────────────────────────────────────

describe('resolveBuilds precedence', () => {
  const scanned: SdBuild[] = [{ id: 'light', source: ['/ws/a/**/*.json'], include: [], transformGroup: 'css' }];

  it('prefers explicit settings builds over the scan', () => {
    const out = resolveBuilds({
      settingsBuilds: [{ id: 'custom', source: ['/ws/z.json'], include: [] }],
      scanned,
    });
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('custom');
  });

  it('prefers a settings source glob over the scan', () => {
    const out = resolveBuilds({ settingsSource: ['/ws/z/**/*.json'], scanned });
    expect(out[0].source).toEqual(['/ws/z/**/*.json']);
  });

  it('uses the scan when no settings are given', () => {
    expect(resolveBuilds({ scanned })[0].id).toBe('light');
  });

  it('falls back to discovered globs and the default transform set', () => {
    const out = resolveBuilds({ fallbackGlobs: ['/ws/tokens/**/*.json'] });
    expect(out[0].id).toBe('default');
    expect(out[0].transforms).toEqual(FALLBACK_TRANSFORMS);
  });

  it('settings transforms override a scanned transformGroup', () => {
    const out = resolveBuilds({ scanned, settingsTransforms: ['name/kebab'] });
    expect(out[0].transforms).toEqual(['name/kebab']);
    expect(out[0].transformGroup).toBeUndefined();
  });

  it('returns nothing when there is nothing to go on', () => {
    expect(resolveBuilds({})).toEqual([]);
  });
});
