// Non-executing scan of a Style Dictionary config.
//
// A real SD project's config is arbitrary JavaScript — the reference shape is a
// module that builds several `new StyleDictionary({...})` instances imperatively,
// one per theme, with no exported handle to grab. Importing it would mean running
// project code inside the extension host, so instead we read it as text and fold
// the few facts the reader needs out of the source.
//
// One SD instance == one build == one theme. That equivalence is what gives the
// graph its theme dimension: the config already separates light/dark/etc. by
// construction, we just have to notice.
//
// Pure: text in, builds out. No fs, no vscode — the caller supplies file contents
// and the directory to resolve relative paths against.

import { rootOf, toGlobPath, toPosix } from './paths';

export interface SdBuild {
  /** Stable identifier, also the theme name shown in the UI. */
  id: string;
  /** Globs whose tokens are emitted by this build. Absolute. */
  source: string[];
  /** Globs whose tokens are available for reference but not emitted. Absolute. */
  include: string[];
  transformGroup?: string;
  transforms?: string[];
  prefix?: string;
  /** CSS selector this build writes under, when the config declares one. */
  selector?: string;
  /** Output file the build writes, when declared — used to name the build. */
  destination?: string;
}

/** Transform set used when the project's config yields nothing usable. */
export const FALLBACK_TRANSFORMS = [
  'attribute/cti',
  'name/kebab',
  'time/seconds',
  'html/icon',
  'color/css',
  'fontFamily/css',
  'cubicBezier/css',
  'strokeStyle/css/shorthand',
  'border/css/shorthand',
  'typography/css/shorthand',
  'transition/css/shorthand',
  'shadow/css/shorthand',
];

/** File names that look like a Style Dictionary config, most specific first. */
export const SD_CONFIG_NAMES = [
  'style-dictionary.config.mjs',
  'style-dictionary.config.js',
  'style-dictionary.config.cjs',
  'style-dictionary.config.ts',
  'sd.config.mjs',
  'sd.config.js',
  'sd.config.ts',
  'build-tokens.mjs',
  'build-tokens.js',
  'config.json',
  'config.js',
  'config.mjs',
];

// ── Source scanning primitives ─────────────────────────────────────────────
//
// Everything below walks the raw text with awareness of strings, template
// literals and comments, so a brace inside `${...}` or a quote inside a comment
// can never throw the balance off.

/** Advance past a quoted string or template literal starting at `i`. Returns the index after it. */
function skipString(text: string, i: number): number {
  const quote = text[i];
  i++;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') { i += 2; continue; }
    if (quote === '`' && c === '$' && text[i + 1] === '{') {
      // Template substitution can nest arbitrary expressions, braces included.
      i = skipBalanced(text, i + 1, '{', '}');
      continue;
    }
    if (c === quote) { return i + 1; }
    i++;
  }
  return i;
}

/** Advance past a // or /* comment starting at `i`, or return `i` unchanged. */
function skipComment(text: string, i: number): number {
  if (text[i] !== '/') { return i; }
  if (text[i + 1] === '/') {
    const nl = text.indexOf('\n', i);
    return nl === -1 ? text.length : nl;
  }
  if (text[i + 1] === '*') {
    const end = text.indexOf('*/', i + 2);
    return end === -1 ? text.length : end + 2;
  }
  return i;
}

/**
 * Index just past the balanced region that opens at `open` index `i`.
 * Strings and comments inside are skipped wholesale.
 */
function skipBalanced(text: string, i: number, open: string, close: string): number {
  let depth = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') { i = skipString(text, i); continue; }
    const afterComment = skipComment(text, i);
    if (afterComment !== i) { i = afterComment; continue; }
    if (c === open) { depth++; }
    else if (c === close) { depth--; if (depth === 0) { return i + 1; } }
    i++;
  }
  return i;
}

/** The balanced region beginning at the first `open` at or after `from`, delimiters included. */
function regionAt(text: string, from: number, open: string, close: string): string | null {
  let i = from;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') { i = skipString(text, i); continue; }
    const afterComment = skipComment(text, i);
    if (afterComment !== i) { i = afterComment; continue; }
    if (c === open) { return text.slice(i, skipBalanced(text, i, open, close)); }
    if (!/\s/.test(c)) { return null; }  // something else came first
    i++;
  }
  return null;
}

/**
 * Offsets of every occurrence of `key:` that sits in real code (not inside a
 * string or comment). Object keys may be quoted, so `'source':` matches too.
 */
function keyOffsets(text: string, key: string): number[] {
  const out: number[] = [];
  const re = new RegExp(`(?:^|[^\\w$.])['"\`]?${key}['"\`]?\\s*:`, 'g');
  // Build a mask of code-vs-not so matches inside strings/comments can be rejected.
  const masked = maskNonCode(text);
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked)) !== null) {
    out.push(m.index + m[0].length);
    re.lastIndex = m.index + m[0].length;
  }
  return out;
}

/**
 * Top-level `key: value` pairs of a balanced `{...}` region, offsets relative to
 * that region. Keys may be quoted (`'high-contrast': …`), which is why this walks the
 * text rather than matching against a masked copy — masking blanks the very
 * quoted key we are trying to read.
 */
function objectEntries(region: string): Array<{ key: string; valueStart: number }> {
  const out: Array<{ key: string; valueStart: number }> = [];
  let i = 1;                       // just inside the opening brace
  const end = region.length - 1;   // just before the closing brace

  while (i < end) {
    // Skip separators and comments between entries.
    const afterComment = skipComment(region, i);
    if (afterComment !== i) { i = afterComment; continue; }
    if (/[\s,;]/.test(region[i])) { i++; continue; }

    let key: string;
    const c = region[i];
    if (c === '"' || c === "'" || c === '`') {
      const stringEnd = skipString(region, i);
      key = region.slice(i + 1, stringEnd - 1);
      i = stringEnd;
    } else {
      const ident = /^[\w$-]+/.exec(region.slice(i));
      if (!ident) { i++; continue; }
      key = ident[0];
      i += key.length;
    }

    while (i < end && /\s/.test(region[i])) { i++; }
    if (region[i] !== ':') { continue; }   // not a key after all (e.g. a spread)
    i++;
    while (i < end && /\s/.test(region[i])) { i++; }

    out.push({ key, valueStart: i });

    // Step over the value so the next iteration starts at the following key.
    const v = region[i];
    if (v === '{')      { i = skipBalanced(region, i, '{', '}'); }
    else if (v === '[') { i = skipBalanced(region, i, '[', ']'); }
    else if (v === '(') { i = skipBalanced(region, i, '(', ')'); }
    else if (v === '"' || v === "'" || v === '`') { i = skipString(region, i); }
    else {
      while (i < end && !/[,\n]/.test(region[i])) {
        if (region[i] === '(') { i = skipBalanced(region, i, '(', ')'); continue; }
        i++;
      }
    }
  }

  return out;
}

/** Replace every string body and comment with spaces, preserving offsets. */
function maskNonCode(text: string): string {
  const out = text.split('');
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      const end = skipString(text, i);
      for (let j = i; j < end; j++) { out[j] = ' '; }
      i = end;
      continue;
    }
    const afterComment = skipComment(text, i);
    if (afterComment !== i) {
      for (let j = i; j < afterComment; j++) { out[j] = ' '; }
      i = afterComment;
      continue;
    }
    i++;
  }
  return out.join('');
}

// ── Binding resolution ─────────────────────────────────────────────────────

type Binding = string | string[];

/**
 * Fold top-level `const` bindings that a config's globs and transform lists are
 * usually assembled from:
 *
 *   const tokensDir  = resolve(__dirname, 'tokens');
 *   const TRANSFORMS = ['attribute/cti', 'name/kebab'];
 *   source: [`${tokensDir}/primitives/**\/*.json`]
 *
 * Without this the globs come out as literal `${tokensDir}/...` and match nothing.
 */
export function collectBindings(text: string, configDir: string): Map<string, Binding> {
  const bindings = new Map<string, Binding>();
  const masked = maskNonCode(text);
  const declRe = /(?:^|[;{}\n])\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g;

  let m: RegExpExecArray | null;
  while ((m = declRe.exec(masked)) !== null) {
    const name = m[1];
    const valueStart = m.index + m[0].length;
    const value = readValue(text, valueStart, bindings, configDir);
    if (value !== undefined) { bindings.set(name, value); }
  }
  return bindings;
}

/** Parse the expression at `start` into a string or string[], if it folds to one. */
function readValue(
  text: string,
  start: number,
  bindings: Map<string, Binding>,
  configDir: string,
): Binding | undefined {
  let i = start;
  while (i < text.length && /\s/.test(text[i])) { i++; }
  if (i >= text.length) { return undefined; }

  const c = text[i];

  if (c === '[') {
    const region = regionAt(text, i, '[', ']');
    if (region === null) { return undefined; }
    return readArrayEntries(region, bindings, configDir);
  }

  if (c === '"' || c === "'" || c === '`') {
    return foldStringLiteral(text.slice(i, skipString(text, i)), bindings, configDir);
  }

  // resolve(...) / path.resolve(...) / join(...) / path.join(...)
  const call = /^(?:path\s*\.\s*)?(resolve|join)\s*\(/.exec(text.slice(i, i + 40));
  if (call) {
    const argsStart = i + call[0].length - 1;
    const region = regionAt(text, argsStart, '(', ')');
    if (region === null) { return undefined; }
    const parts = readArrayEntries(region, bindings, configDir);
    if (parts.length === 0) { return undefined; }
    return joinPathParts(parts, configDir);
  }

  // Bare identifier alias: `const b = a;`
  const ident = /^([A-Za-z_$][\w$]*)\s*[;,\n]/.exec(text.slice(i, i + 64));
  if (ident && bindings.has(ident[1])) { return bindings.get(ident[1]); }

  return undefined;
}

/** Split a balanced `[...]` or `(...)` region into its foldable string entries. */
function readArrayEntries(
  region: string,
  bindings: Map<string, Binding>,
  configDir: string,
): string[] {
  const inner = region.slice(1, -1);
  const out: string[] = [];
  let i = 0;
  while (i < inner.length) {
    const c = inner[i];
    if (c === '"' || c === "'" || c === '`') {
      const end = skipString(inner, i);
      const folded = foldStringLiteral(inner.slice(i, end), bindings, configDir);
      if (folded !== undefined) { out.push(folded); }
      i = end;
      continue;
    }
    const afterComment = skipComment(inner, i);
    if (afterComment !== i) { i = afterComment; continue; }
    // A bare identifier entry that resolves to a string (e.g. `[tokensDir]`).
    const ident = /^([A-Za-z_$][\w$]*)/.exec(inner.slice(i));
    if (ident) {
      const bound = bindings.get(ident[1]);
      if (typeof bound === 'string') { out.push(bound); }
      else if (ident[1] === '__dirname') { out.push(configDir); }
      i += ident[1].length;
      continue;
    }
    i++;
  }
  return out;
}

/** Resolve a quoted string or template literal to a plain string, if it folds. */
function foldStringLiteral(
  literal: string,
  bindings: Map<string, Binding>,
  configDir: string,
): string | undefined {
  const quote = literal[0];
  const body = literal.slice(1, -1);
  if (quote !== '`') { return body; }

  let out = '';
  let i = 0;
  while (i < body.length) {
    if (body[i] === '$' && body[i + 1] === '{') {
      const end = skipBalanced(body, i + 1, '{', '}');
      const expr = body.slice(i + 2, end - 1).trim();
      const bound = bindings.get(expr);
      if (typeof bound === 'string') { out += bound; }
      else if (expr === '__dirname') { out += configDir; }
      else { return undefined; }  // unfoldable — better no glob than a wrong one
      i = end;
      continue;
    }
    out += body[i];
    i++;
  }
  return out;
}

/** Join path segments the way `path.resolve` would, treating `__dirname` as configDir. */
function joinPathParts(parts: string[], configDir: string): string {
  let out = '';
  for (const part of parts) {
    if (rootOf(part)) { out = part; continue; }  // absolute segment resets
    out = out === '' ? part : `${out.replace(/\/+$/, '')}/${part.replace(/^\/+/, '')}`;
  }
  if (!rootOf(out)) {
    out = `${configDir.replace(/\/+$/, '')}/${out}`;
  }
  return normalizePath(out);
}

/** Collapse `.` and `..` segments. Kept local so the module stays fs-free. */
function normalizePath(p: string): string {
  const root = rootOf(p);
  const out: string[] = [];
  for (const seg of p.slice(root.length).split('/')) {
    if (seg === '' || seg === '.') { continue; }
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  return root + out.join('/');
}

// ── Build extraction ───────────────────────────────────────────────────────

/** Read a string-valued key out of an object region, folding bindings. */
function readStringKey(
  region: string,
  key: string,
  bindings: Map<string, Binding>,
  configDir: string,
): string | undefined {
  for (const off of keyOffsets(region, key)) {
    const value = readValue(region, off, bindings, configDir);
    if (typeof value === 'string') { return value; }
  }
  return undefined;
}

/** Read an array-valued key out of an object region, folding bindings and aliases. */
function readArrayKey(
  region: string,
  key: string,
  bindings: Map<string, Binding>,
  configDir: string,
): string[] | undefined {
  for (const off of keyOffsets(region, key)) {
    const value = readValue(region, off, bindings, configDir);
    if (Array.isArray(value)) { return value; }
    // `transforms: TRANSFORMS` — an identifier pointing at a top-level array.
    const ident = /^\s*([A-Za-z_$][\w$]*)/.exec(region.slice(off, off + 64));
    if (ident) {
      const bound = bindings.get(ident[1]);
      if (Array.isArray(bound)) { return bound; }
    }
  }
  return undefined;
}

/**
 * Collect `hooks.transformGroups` declarations from anywhere in the file.
 *
 * A config that registers its own group — `transformGroups: { 'app-css': TRANSFORMS }`
 * — and then refers to it by name would otherwise hand us a group name Style
 * Dictionary has never heard of. Resolving the name to its transform list here
 * means the reader can run the project's real pipeline without registering
 * anything. The declaration is often on a shared config object rather than
 * inside the instance, so this scans the whole source rather than one region.
 */
export function collectTransformGroups(
  text: string,
  bindings: Map<string, Binding>,
  configDir: string,
): Map<string, string[]> {
  const groups = new Map<string, string[]>();

  for (const off of keyOffsets(text, 'transformGroups')) {
    const region = regionAt(text, off, '{', '}');
    if (!region) { continue; }

    for (const { key, valueStart } of objectEntries(region)) {
      const value = readValue(region, valueStart, bindings, configDir);
      if (Array.isArray(value)) { groups.set(key, value); continue; }
      // `'app-css': TRANSFORMS` — an identifier pointing at a top-level array.
      const ident = /^([A-Za-z_$][\w$]*)/.exec(region.slice(valueStart, valueStart + 64));
      if (ident) {
        const bound = bindings.get(ident[1]);
        if (Array.isArray(bound)) { groups.set(key, bound); }
      }
    }
  }

  return groups;
}

/**
 * Pick the platform object most likely to be the CSS one — the transforms and
 * prefix we care about are the ones that produce custom-property names.
 */
function selectCssPlatform(
  configRegion: string,
  bindings: Map<string, Binding>,
  configDir: string,
): { region: string; selector?: string; destination?: string } | undefined {
  const platformsOff = keyOffsets(configRegion, 'platforms')[0];
  if (platformsOff === undefined) { return undefined; }
  const platformsRegion = regionAt(configRegion, platformsOff, '{', '}');
  if (!platformsRegion) { return undefined; }

  // Each key inside `platforms` maps to one platform object.
  const candidates: Array<{ region: string; selector?: string; destination?: string }> = [];
  for (const { valueStart } of objectEntries(platformsRegion)) {
    const region = regionAt(platformsRegion, valueStart, '{', '}');
    if (!region) { continue; }
    candidates.push({
      region,
      selector:    readStringKey(region, 'selector', bindings, configDir),
      destination: readStringKey(region, 'destination', bindings, configDir),
    });
  }

  if (candidates.length === 0) { return undefined; }
  return candidates.find(c => c.destination?.endsWith('.css')) ?? candidates[0];
}

/** Derive a stable, human-meaningful build id from its destination or selector. */
export function deriveBuildId(
  destination: string | undefined,
  selector: string | undefined,
  index: number,
): string {
  if (destination) {
    const base = destination.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    const last = base.split('.').pop();
    if (last) { return last; }
  }
  if (selector) {
    if (selector.trim() === ':root') { return 'light'; }
    // `.dark` → dark;  [data-theme="high-contrast"] → high-contrast
    const attr = /=\s*["']?([\w-]+)["']?\s*\]/.exec(selector);
    if (attr) { return attr[1]; }
    const cls = /^\s*\.([\w-]+)/.exec(selector);
    if (cls) { return cls[1]; }
  }
  return `build${index + 1}`;
}

/**
 * Scan config source for every Style Dictionary instance it constructs.
 *
 * Recognises `new StyleDictionary({...})`, `StyleDictionary.extend({...})`, and
 * a plain `export default {...}` config. Returns one build per instance, in
 * source order — which for a light/dark/theme config is the theme order.
 */
export function scanSdConfig(text: string, configDir: string): SdBuild[] {
  configDir = toGlobPath(configDir);
  const bindings = collectBindings(text, configDir);
  const customGroups = collectTransformGroups(text, bindings, configDir);
  const masked   = maskNonCode(text);
  const builds: SdBuild[] = [];

  const ctorRe = /new\s+StyleDictionary\s*\(|StyleDictionary\s*\.\s*extend\s*\(/g;
  const regions: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = ctorRe.exec(masked)) !== null) {
    const region = regionAt(text, m.index + m[0].length - 1, '(', ')');
    if (!region) { continue; }
    const objRegion = regionAt(region, 1, '{', '}');
    if (objRegion) { regions.push(objRegion); }
    ctorRe.lastIndex = m.index + m[0].length;
  }

  // A declarative `export default { source: [...], platforms: {...} }` config.
  if (regions.length === 0) {
    const defRe = /export\s+default\s*|module\s*\.\s*exports\s*=\s*/g;
    while ((m = defRe.exec(masked)) !== null) {
      const region = regionAt(text, m.index + m[0].length, '{', '}');
      if (region) { regions.push(region); }
    }
  }

  regions.forEach((region, index) => {
    const source  = readArrayKey(region, 'source',  bindings, configDir) ?? [];
    const include = readArrayKey(region, 'include', bindings, configDir) ?? [];
    if (source.length === 0 && include.length === 0) { return; }

    const platform = selectCssPlatform(region, bindings, configDir);
    const build: SdBuild = {
      id: deriveBuildId(platform?.destination, platform?.selector, index),
      source: source.map(g => absolutize(g, configDir)),
      include: include.map(g => absolutize(g, configDir)),
    };
    if (platform) {
      const transformGroup = readStringKey(platform.region, 'transformGroup', bindings, configDir);
      const transforms     = readArrayKey(platform.region, 'transforms', bindings, configDir);
      const prefix         = readStringKey(platform.region, 'prefix', bindings, configDir);
      // A project-registered group is only a name to Style Dictionary unless we
      // register it too, so inline it as an explicit transform list instead.
      const custom = transformGroup ? customGroups.get(transformGroup) : undefined;
      if (custom)              { build.transforms     = custom; }
      else if (transformGroup) { build.transformGroup = transformGroup; }
      if (transforms)     { build.transforms     = transforms; }
      if (prefix)         { build.prefix         = prefix; }
      if (platform.selector)    { build.selector    = platform.selector; }
      if (platform.destination) { build.destination = platform.destination; }
    }
    builds.push(build);
  });

  return dedupeBuildIds(builds);
}

/** Two builds writing the same destination would otherwise collide as one theme. */
function dedupeBuildIds(builds: SdBuild[]): SdBuild[] {
  const seen = new Map<string, number>();
  return builds.map(b => {
    const n = seen.get(b.id) ?? 0;
    seen.set(b.id, n + 1);
    return n === 0 ? b : { ...b, id: `${b.id}-${n + 1}` };
  });
}

function absolutize(glob: string, configDir: string): string {
  return rootOf(glob) ? normalizePath(glob) : normalizePath(`${configDir.replace(/\/+$/, '')}/${glob}`);
}

// ── Fallback discovery ─────────────────────────────────────────────────────

/**
 * Derive token globs from a list of candidate JSON files when no config could be
 * scanned. Caller supplies the paths of files that actually contain a `$value`
 * (or legacy `value`) key, and gets back one glob per directory holding them.
 */
export function globsFromTokenFiles(tokenFilePaths: string[]): string[] {
  const dirs = new Set<string>();
  for (const p of tokenFilePaths) {
    const dir = toGlobPath(p).replace(/\/[^/]*$/, '');
    dirs.add(dir);
  }
  // Collapse child directories into a recursive glob on the shallowest ancestor.
  const roots = [...dirs].sort((a, b) => a.length - b.length).filter((d, _i, all) =>
    !all.some(other => other.length < d.length && d.startsWith(`${other}/`)),
  );
  return roots.map(d => `${d}/**/*.json`);
}

/** Quick structural test: does this JSON text declare DTCG tokens? */
export function looksLikeTokenFile(text: string): boolean {
  return /"\$?value"\s*:/.test(text);
}

/**
 * Final say on which builds the reader uses: explicit settings win over the
 * config scan, which wins over a bare glob fallback.
 */
export function resolveBuilds(opts: {
  settingsBuilds?: SdBuild[];
  settingsSource?: string[];
  settingsTransforms?: string[];
  settingsPrefix?: string;
  scanned?: SdBuild[];
  fallbackGlobs?: string[];
}): SdBuild[] {
  const { settingsBuilds, settingsSource, settingsTransforms, settingsPrefix } = opts;

  const applyOverrides = (builds: SdBuild[]): SdBuild[] => builds.map(b => ({
    ...b,
    ...(settingsTransforms && settingsTransforms.length > 0
      ? { transforms: settingsTransforms, transformGroup: undefined }
      : {}),
    ...(settingsPrefix ? { prefix: settingsPrefix } : {}),
    ...(b.transformGroup || b.transforms ? {} : { transforms: FALLBACK_TRANSFORMS }),
  }));

  if (settingsBuilds && settingsBuilds.length > 0) { return applyOverrides(settingsBuilds); }

  if (settingsSource && settingsSource.length > 0) {
    return applyOverrides([{ id: 'default', source: settingsSource, include: [] }]);
  }

  if (opts.scanned && opts.scanned.length > 0) { return applyOverrides(opts.scanned); }

  const globs = opts.fallbackGlobs ?? [];
  if (globs.length === 0) { return []; }
  return applyOverrides([{ id: 'default', source: globs, include: [] }]);
}

// ── Load order of the token files (VAR-127) ─────────────────────────────────

/** A glob as a regular expression: `**`, `*`, `?` and `{a,b}` — what Style Dictionary configs use. */
function globToRegExp(glob: string): RegExp {
  const g = toPosix(glob);
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++;
        if (g[i + 1] === '/') { i++; re += '(?:.*/)?'; } else { re += '.*'; }
      } else { re += '[^/]*'; }
    } else if (c === '?') { re += '[^/]';
    } else if (c === '{') { re += '(?:';
    } else if (c === '}') { re += ')';
    } else if (c === ',' && /\{[^}]*$/.test(g.slice(0, i))) { re += '|';
    } else { re += c.replace(/[.+^$()|[\]\\]/g, '\\$&'); }
  }
  return new RegExp(`^${re}$`);
}

export interface FileLoadOrder {
  fileOrder: string[];
  /** `sd-config` when the config's own `source` order decided it; `unknown` when nothing in it matched. */
  method:    'sd-config' | 'unknown';
}

/**
 * The order the token files are compiled in: what a Style Dictionary config's
 * `source` arrays say. Builds in the order the config lists them, each build's
 * globs in order, the files a glob matches alphabetically within it. A file
 * claimed by an earlier glob keeps that place. Files no glob matches — ones the
 * user added by hand — go last.
 *
 * Pure: `files` are workspace-relative, the globs absolute, so the workspace
 * root joins the two.
 */
export function orderFilesBySources(builds: readonly SdBuild[], files: readonly string[], workspaceRoot: string): FileLoadOrder {
  const root = toPosix(workspaceRoot).replace(/\/$/, '');
  const abs  = new Map(files.map(f => [f, `${root}/${toPosix(f)}`] as const));
  const placed = new Set<string>();
  const fileOrder: string[] = [];

  for (const build of builds) {
    for (const glob of build.source) {
      const re = globToRegExp(glob);
      const hits = files.filter(f => !placed.has(f) && re.test(abs.get(f)!)).sort((a, b) => a.localeCompare(b));
      for (const f of hits) { placed.add(f); fileOrder.push(f); }
    }
  }
  const matched = fileOrder.length;
  fileOrder.push(...files.filter(f => !placed.has(f)).sort((a, b) => a.localeCompare(b)));
  return { fileOrder, method: matched > 0 ? 'sd-config' : 'unknown' };
}
