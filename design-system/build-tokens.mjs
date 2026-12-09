import StyleDictionary from 'style-dictionary';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const tokensDir = resolve(__dirname, 'tokens');
const tmpDir = resolve(__dirname, '../.varcanvas-build');
// Where the generated stylesheet goes. The VS Code webview is the default; any
// other consumer (the Figma plugin) names its own with `--out <file>`, so a
// product compiles the design system into itself rather than reading another
// product's copy.
const outArg  = process.argv.indexOf('--out');
const outFile = outArg !== -1 && process.argv[outArg + 1]
  ? resolve(process.cwd(), process.argv[outArg + 1])
  : resolve(__dirname, '../apps/vscode/webview-ui/src/tokens.css');
mkdirSync(dirname(outFile), { recursive: true });

// Token tiers, in cascade order: global → semantic → component.
// Only the semantic tier is themed; component tokens pick up theming through
// the semantic tokens they reference.
const TIERS = ['primitives', 'semantic', 'component'];
const darkFile = join(tokensDir, 'themes/dark.json');

mkdirSync(tmpDir, { recursive: true });

// CSS transforms without size/rem (which converts px → rem) and without the
// typography shorthand (our font tokens aren't that shape yet, VAR-159).
// Shadows are DTCG shadow objects since VAR-160, so their shorthand is in.
const TRANSFORMS = [
  'attribute/cti',
  'name/kebab',
  'time/seconds',
  'color/css',
  'asset/url',
  'cubicBezier/css',
  'strokeStyle/css/shorthand',
  'border/css/shorthand',
  'shadow/css/shorthand',
  'transition/css/shorthand',
];

const sharedConfig = {
  hooks: {
    transformGroups: { 'varcanvas-css': TRANSFORMS },
  },
  log: { verbosity: 'silent' },
};

// ── Dark dependency closure ──────────────────────────────────────────
// Themes are applied on nested elements (data-theme on app/modal roots), not
// on <html>. A custom property declared on :root as var(--x) is resolved AT
// :root, so descendants inherit the light result even inside a dark host.
// The dark block therefore has to re-declare every token whose reference
// chain reaches a dark override, not only the overrides themselves.

const jsonFiles = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? jsonFiles(p) : name.endsWith('.json') ? [p] : [];
});

const flatten = (obj, prefix = [], out = new Map()) => {
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith('$') || !val || typeof val !== 'object') continue;
    if ('$value' in val) out.set([...prefix, key].join('.'), val.$value);
    else flatten(val, [...prefix, key], out);
  }
  return out;
};

const refsOf = value =>
  typeof value === 'string' ? [...value.matchAll(/\{([^}]+)\}/g)].map(m => m[1])
  : value && typeof value === 'object' ? Object.values(value).flatMap(refsOf)
  : [];

const baseTokens = new Map();
for (const tier of TIERS) {
  for (const file of jsonFiles(join(tokensDir, tier))) {
    flatten(JSON.parse(readFileSync(file, 'utf8')), [], baseTokens);
  }
}
const darkOverrides = flatten(JSON.parse(readFileSync(darkFile, 'utf8')));
const effective = new Map([...baseTokens, ...darkOverrides]);

const darkTokens = new Set(darkOverrides.keys());
for (let grew = true; grew; ) {
  grew = false;
  for (const [path, value] of effective) {
    if (!darkTokens.has(path) && refsOf(value).some(ref => darkTokens.has(ref))) {
      darkTokens.add(path);
      grew = true;
    }
  }
}

// ── Light build  →  :root ────────────────────────────────────────────
const lightSD = new StyleDictionary({
  ...sharedConfig,
  // Literal globs, not TIERS.map(): the extension reads this file as text
  // (src/lib/sdConfigScan.ts) and can only fold string/template entries.
  source: [
    `${tokensDir}/primitives/**/*.json`,
    `${tokensDir}/semantic/**/*.json`,
    `${tokensDir}/component/**/*.json`,
  ],
  platforms: {
    css: {
      transformGroup: 'varcanvas-css',
      buildPath: `${tmpDir}/`,
      files: [{
        destination: 'light.css',
        format: 'css/variables',
        options: { selector: ':root', outputReferences: true },
      }],
    },
  },
});

await lightSD.buildAllPlatforms();

// ── Dark build  →  [data-theme="dark"] ───────────────────────────────
const darkSD = new StyleDictionary({
  ...sharedConfig,
  include: [
    `${tokensDir}/primitives/**/*.json`,
    `${tokensDir}/semantic/**/*.json`,
    `${tokensDir}/component/**/*.json`,
  ],
  source: [darkFile],
  platforms: {
    css: {
      transformGroup: 'varcanvas-css',
      buildPath: `${tmpDir}/`,
      files: [{
        destination: 'dark.css',
        format: 'css/variables',
        filter: token => darkTokens.has(token.path.join('.')),
        options: { selector: '[data-theme="dark"]', outputReferences: true },
      }],
    },
  },
});

await darkSD.buildAllPlatforms();

// ── Concatenate ───────────────────────────────────────────────────────
const light = readFileSync(`${tmpDir}/light.css`, 'utf8');
const dark  = readFileSync(`${tmpDir}/dark.css`,  'utf8');
writeFileSync(outFile, light + '\n' + dark);

console.log(`✓ tokens.css generated (${darkOverrides.size} dark overrides, ${darkTokens.size - darkOverrides.size} dependents re-declared)`);
