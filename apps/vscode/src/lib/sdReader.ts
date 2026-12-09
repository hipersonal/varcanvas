// DTCG JSON → TokenGraph, using Style Dictionary itself as the parser.
//
// Why SD and not a hand-written DTCG loader: the CSS custom-property name a
// token ends up with is produced by SD's name transforms over the token's *path*
// (`name/kebab` joins `["font","h1","line-height"]` into `font-h1-line-height`).
// That direction is not invertible — splitting `--font-h1-line-height` on `-`
// gives four segments, not three — so anything that derives a path from a name
// is guessing. Running the project's own transform pipeline means the names in
// the graph are, by construction, the names that get compiled.
//
// One SdBuild == one SD instance == one theme. Tokens carry their build id so
// light/dark/high-contrast declarations of the same custom property stay distinct
// instead of overwriting each other in a flat map.
//
// SD 5.x is ESM-only while this extension compiles to CommonJS, so it is loaded
// with `await import()` — never a static import, which will not compile under
// `module: Node16`.

import * as fs from 'fs';
import * as path from 'path';
import { displayCategory } from './dtcgType';
import { DTCG_FONT_WEIGHTS, formatFont } from './font';
import { inferTokenType, type TokenEntry } from '../tokenParser';
import { componentsToHex } from '../color';
import { FALLBACK_TRANSFORMS, type SdBuild } from './sdConfigScan';
import { offsetOfProperty } from './jsonEdit';

/** A token as the reader sees it — a TokenEntry plus its JSON provenance. */
export interface JsonTokenEntry extends TokenEntry {
  /** Theme (build id) this declaration belongs to. */
  theme: string;
  /** DTCG path within its file, e.g. ["font","h1","line-height"]. */
  jsonPath: string[];
  /** Workspace-relative JSON file declaring it. */
  jsonFile: string;
  /** Declared DTCG $type, verbatim. */
  dtcgType?: string;
  /** False for composite values (shadow/typography objects) we can render but not edit. */
  editable: boolean;
}

export interface SdReadResult {
  tokens: JsonTokenEntry[];
  themes: string[];
  /** Workspace-relative paths of every JSON file that contributed a token. */
  files: string[];
  /** Human-readable problems worth surfacing; never thrown. */
  diagnostics: string[];
}

// ── Value stringification ──────────────────────────────────────────────────

const REF_RE = /\{([^{}]+)\}/g;

/**
 * Render any DTCG value as the CSS string it stands for.
 *
 * Guards the object shape before any `in` check — `'colorSpace' in 700` is a
 * TypeError, and `{"$type":"number","$value":700}` is an entirely ordinary token
 * (every font weight in a typography scale looks like that).
 */
export function stringifyTokenValue(value: unknown, dtcgType?: string): string {
  if (value === null || value === undefined) { return ''; }
  // String (VAR-174): the canvas edits CSS, where text content is a quoted
  // string. JSON stores it bare, so quote it on the way in — otherwise editing
  // the value re-infers it as untyped and the write drops its `$type`. An alias
  // (already `var(--x)` by now) is a reference, not text, and stays bare.
  if (typeof value === 'string' && dtcgType === 'string' && !/^var\(/.test(value)) {
    return `"${value.replace(/[\\"]/g, '\\$&')}"`;
  }
  if (typeof value === 'string')  { return value; }
  if (typeof value === 'number')  { return String(value); }
  if (typeof value === 'boolean') { return String(value); }

  if (Array.isArray(value)) {
    if (dtcgType === 'cubicBezier' && value.length === 4) {
      return `cubic-bezier(${value.join(', ')})`;
    }
    // fontFamily stacks, multi-part shadows and gradients are all comma-joined.
    return value.map(v => stringifyTokenValue(v, dtcgType === 'shadow' ? 'shadow' : undefined)).join(', ');
  }

  if (typeof value !== 'object') { return String(value); }
  const o = value as Record<string, unknown>;

  // DTCG 2025.10 colour object.
  if ('colorSpace' in o) {
    if (typeof o.hex === 'string') { return o.hex; }
    const components = o.components as [number, number, number] | undefined;
    if (Array.isArray(components)) {
      try {
        return componentsToHex({
          colorSpace: String(o.colorSpace),
          components,
          alpha: typeof o.alpha === 'number' ? o.alpha : 1,
        });
      } catch {
        // initColor() not yet called — a raw component list still beats nothing.
        return `color(${o.colorSpace} ${components.join(' ')})`;
      }
    }
    return '';
  }

  // Dimension / duration object form: { value: 16, unit: 'px' }.
  if ('unit' in o && 'value' in o) { return `${o.value}${o.unit}`; }

  if ('offsetX' in o || 'offsetY' in o || 'blur' in o) {
    const parts = [
      o.inset ? 'inset' : '',
      stringifyTokenValue(o.offsetX ?? '0'),
      stringifyTokenValue(o.offsetY ?? '0'),
      stringifyTokenValue(o.blur ?? '0'),
      stringifyTokenValue(o.spread ?? '0'),
      stringifyTokenValue(o.color ?? ''),
    ];
    return parts.filter(Boolean).join(' ');
  }

  if ('style' in o && 'width' in o && 'color' in o) {
    return [o.width, o.style, o.color].map(v => stringifyTokenValue(v)).join(' ');
  }

  if ('duration' in o && ('timingFunction' in o || 'delay' in o)) {
    return [o.duration, o.timingFunction, o.delay]
      .filter(v => v !== undefined)
      .map(v => stringifyTokenValue(v, 'cubicBezier'))
      .join(' ');
  }

  if ('fontFamily' in o || 'fontSize' in o) {
    const size = stringifyTokenValue(o.fontSize ?? '');
    const lh   = o.lineHeight !== undefined ? `/${stringifyTokenValue(o.lineHeight)}` : '';
    return [
      stringifyTokenValue(o.fontWeight ?? ''),
      `${size}${lh}`,
      stringifyTokenValue(o.fontFamily ?? '', 'fontFamily'),
    ].filter(s => s && s !== '/').join(' ');
  }

  if ('dashArray' in o) {
    return `dashed ${stringifyTokenValue(o.dashArray)}`;
  }

  return JSON.stringify(value);
}

/**
 * Map a DTCG $type onto the three display categories the graph draws columns
 * for. Types with no unambiguous mapping return undefined so the caller can
 * fall back to `inferTokenType` — the same name/value heuristic the CSS reader
 * uses, which keeps the two readers agreeing on the same token.
 */
/**
 * Display category for a declared `$type`.
 *
 * Delegates to the shared derivation (VAR-130) so JSON and CSS cannot disagree
 * about what a `dimension` looks like on the canvas. The token's name is passed
 * because `dimension` splits on it: a font size is text, a gap is spacing.
 */
export function mapDtcgTypeToCategory(
  dtcgType: string | undefined,
  name = '',
): TokenEntry['type'] {
  return displayCategory(dtcgType, name);
}

/** Every `{a.b.c}` alias in a value, including ones nested inside composite objects. */
export function collectRefPaths(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    REF_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = REF_RE.exec(value)) !== null) { out.push(m[1]); }
    return out;
  }
  if (Array.isArray(value)) {
    for (const v of value) { collectRefPaths(v, out); }
    return out;
  }
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) { collectRefPaths(v, out); }
  }
  return out;
}

/**
 * Rebuild the raw value the way `outputReferences: true` would: aliases stay as
 * `var(--other-token)` rather than resolving to a literal. The rest of the
 * pipeline — `computeLevels`, `computeTypes`, `detectCollections` and the whole
 * webview — reads `var()` refs out of this string, so preserving them here is
 * what lets the JSON reader drop in without touching any of it.
 */
/** A DTCG value with every `{a.b}` alias, at any depth, rewritten as `var(--a-b)`. */
export function aliasesToVars(value: unknown, pathToCssName: Map<string, string>): unknown {
  if (typeof value === 'string') {
    return value.replace(REF_RE, (whole, refPath: string) => {
      const cssName = pathToCssName.get(refPath.trim());
      return cssName ? `var(${cssName})` : whole;
    });
  }
  if (Array.isArray(value)) { return value.map(v => aliasesToVars(v, pathToCssName)); }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, aliasesToVars(v, pathToCssName)]));
  }
  return value;
}

export function rawValueWithRefs(
  originalValue: unknown,
  transformedValue: unknown,
  dtcgType: string | undefined,
  pathToCssName: Map<string, string>,
): string {
  if (typeof originalValue === 'string' && REF_RE.test(originalValue)) {
    REF_RE.lastIndex = 0;
    return aliasesToVars(originalValue, pathToCssName) as string;
  }
  // A composite whose fields alias other tokens — a shadow's colour, say.
  // Stringify the ORIGINAL with each alias as var(), so the reference survives
  // into the CSS-shaped value and can be drawn onto the field it feeds
  // (VAR-160). The transformed value has them resolved to literals.
  if (typeof originalValue === 'object' && originalValue !== null && collectRefPaths(originalValue).length > 0) {
    return stringifyTokenValue(aliasesToVars(originalValue, pathToCssName), dtcgType);
  }
  return stringifyTokenValue(transformedValue, dtcgType);
}

/**
 * A DTCG typography value as a CSS `font` shorthand (VAR-159), with the style
 * DTCG has no field for taken from $extensions. Named weights become numbers
 * where CSS wouldn't read the name; multi-word families get their quotes.
 * letterSpacing is not in the result — the shorthand has no place for it.
 */
export function typographyToCss(value: Record<string, unknown>, fontStyle?: string): string {
  const family = Array.isArray(value.fontFamily)
    ? value.fontFamily.map(f => { const s = String(f); return /\s/.test(s) && !/^["']/.test(s) ? `"${s}"` : s; }).join(', ')
    : stringifyTokenValue(value.fontFamily ?? '');
  const weightRaw = value.fontWeight === undefined ? undefined : stringifyTokenValue(value.fontWeight);
  const weight = weightRaw && !['bold', 'normal'].includes(weightRaw) && weightRaw in DTCG_FONT_WEIGHTS
    ? String(DTCG_FONT_WEIGHTS[weightRaw]) : weightRaw;
  return formatFont({
    fontStyle,
    fontWeight: weight,
    fontSize:   stringifyTokenValue(value.fontSize ?? ''),
    lineHeight: value.lineHeight === undefined ? undefined : stringifyTokenValue(value.lineHeight),
    fontFamily: family,
    extras:     [],
  });
}

// ── Reader ─────────────────────────────────────────────────────────────────

/** Minimal shape of the SD tokens we consume — avoids a type-only ESM import. */
interface TransformedTokenish {
  name: string;
  path: string[];
  filePath: string;
  isSource: boolean;
  $type?: string;
  type?: string;
  $value?: unknown;
  value?: unknown;
  original: { $value?: unknown; value?: unknown; $extensions?: Record<string, unknown> };
  $extensions?: Record<string, unknown>;
}

/** The token's property in its source file as `{ line (1-based), offset }`; the text is read once per file. */
function positionInFile(
  filePath: string, tokenPath: string[], cache: Map<string, string | undefined>,
): { line: number; offset: number } | undefined {
  if (!cache.has(filePath)) {
    try { cache.set(filePath, fs.readFileSync(filePath, 'utf8')); } catch { cache.set(filePath, undefined); }
  }
  const text = cache.get(filePath);
  if (text === undefined) { return undefined; }
  const offset = offsetOfProperty(text, tokenPath);
  if (offset === undefined) { return undefined; }
  let line = 1;
  for (let i = 0; i < offset; i++) { if (text.charCodeAt(i) === 10) { line++; } }
  return { line, offset };
}

/**
 * Number each token by where its property sits in its file (VAR-191), per theme
 * because every build re-reads the same files. Style Dictionary does not hand
 * tokens back in document order: it merges the source files into one tree, so
 * two files that share a group interleave by group, not by position.
 */
function assignDeclIndex(tokens: JsonTokenEntry[], offsets: Map<JsonTokenEntry, number>): void {
  const groups = new Map<string, JsonTokenEntry[]>();
  for (const t of tokens) {
    if (!offsets.has(t)) { continue; }
    const key = `${t.theme}\u0000${t.file}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => offsets.get(a)! - offsets.get(b)!);
    group.forEach((t, i) => { t.declIndex = i; });
  }
}

const TFLOW_NS       = 'net.lonko.varcanvas';
const TFLOW_NS_LEGACY = 'net.lonko.tokenflow';

/** The font style a typography token keeps in $extensions (DTCG has no field for it). */
function fontStyleOf(token: TransformedTokenish): string | undefined {
  const exts = token.original.$extensions ?? token.$extensions;
  const ext = exts?.[TFLOW_NS] as Record<string, unknown> | undefined;
  const style = ext?.['fontStyle'];
  return typeof style === 'string' && style !== 'normal' ? style : undefined;
}

/** A project-authored cssName override, when the token carries one (current or legacy namespace). */
function cssNameOverride(token: TransformedTokenish): string | undefined {
  const exts = token.original.$extensions ?? token.$extensions;
  const ext = (exts?.[TFLOW_NS] ?? exts?.[TFLOW_NS_LEGACY]) as
    | Record<string, unknown>
    | undefined;
  const name = ext?.['cssName'];
  return typeof name === 'string' ? name : undefined;
}

/**
 * Run one SD instance per build and flatten the results into TokenEntry rows.
 *
 * A build that fails to compile contributes a diagnostic and no tokens; it never
 * throws, because a single broken reference in one theme must not empty the
 * graph for all of them.
 */
export async function readTokensViaSd(
  builds: SdBuild[],
  opts: { workspaceRoot: string },
): Promise<SdReadResult> {
  const tokens: JsonTokenEntry[] = [];
  const themes: string[] = [];
  const files = new Set<string>();
  const diagnostics: string[] = [];
  const fileText = new Map<string, string | undefined>();
  const offsets  = new Map<JsonTokenEntry, number>();

  if (builds.length === 0) {
    return { tokens: [], themes: [], files: [], diagnostics: ['No token sources configured.'] };
  }

  let StyleDictionary: new (config: unknown) => {
    hasInitialized: Promise<unknown>;
    getPlatformTokens: (platform: string) => Promise<{ allTokens: TransformedTokenish[] }>;
  };
  try {
    StyleDictionary = (await import('style-dictionary')).default as never;
  } catch (err) {
    return {
      tokens: [], themes: [], files: [],
      diagnostics: [`Could not load style-dictionary: ${describe(err)}`],
    };
  }

  for (const build of builds) {
    themes.push(build.id);
    try {
      const compile = async (platform: Record<string, unknown>) => {
        if (build.prefix) { platform.prefix = build.prefix; }
        const sd = new StyleDictionary({
          source:  build.source,
          include: build.include,
          // `brokenReferences` only accepts 'throw' | 'console'; 'console' is the
          // non-throwing one, so a dangling alias degrades to a warning.
          log: { verbosity: 'silent', warnings: 'warn', errors: { brokenReferences: 'console' } },
          platforms: { varcanvas: platform },
        });
        await sd.hasInitialized;
        return sd.getPlatformTokens('varcanvas');
      };

      let dict: { allTokens: TransformedTokenish[] };
      try {
        dict = await compile(build.transformGroup
          ? { transformGroup: build.transformGroup }
          : { transforms: build.transforms ?? FALLBACK_TRANSFORMS });
      } catch (err) {
        // A transform or group the project registers at runtime is invisible to
        // a static scan. Names from the default set are better than no graph —
        // and Phase 6's CSS cross-check is what catches it if they are wrong.
        if (!/transform/i.test(describe(err))) { throw err; }
        diagnostics.push(
          `Build "${build.id}": ${describe(err).trim().split('\n')[0]} ` +
          `Falling back to the default transform set — token names may not match the compiled CSS.`,
        );
        dict = await compile({ transforms: FALLBACK_TRANSFORMS });
      }

      // Built from *all* tokens, including include-only ones: a theme's aliases
      // resolve against primitives the theme itself never emits.
      const pathToCssName = new Map<string, string>();
      for (const t of dict.allTokens) {
        pathToCssName.set(t.path.join('.'), toCssName(t));
      }

      for (const t of dict.allTokens) {
        if (!t.isSource) { continue; }  // include-only: referenceable, not emitted

        const cssName  = toCssName(t);
        const dtcgType = t.$type ?? t.type;
        const original = t.original.$value ?? t.original.value;
        const rawValue = rawValueWithRefs(
          original,
          t.$value ?? t.value,
          dtcgType,
          pathToCssName,
        );

        const refs = collectRefPaths(original)
          .map(p => pathToCssName.get(p.trim()))
          .filter((n): n is string => n !== undefined);

        // Typography (VAR-159): the CSS value is the `font` shorthand, style
        // included from $extensions; letter-spacing, which the shorthand can't
        // hold, travels alongside as a composite field.
        let cssValue = rawValue;
        let compositeFields: Record<string, string> | undefined;
        if (dtcgType === 'typography' && typeof original === 'object' && original !== null && !Array.isArray(original)) {
          const withVars = aliasesToVars(original, pathToCssName) as Record<string, unknown>;
          cssValue = typographyToCss(withVars, fontStyleOf(t));
          if (withVars.letterSpacing !== undefined) {
            compositeFields = { letterSpacing: stringifyTokenValue(withVars.letterSpacing) };
          }
        }

        const relFile = toRelative(t.filePath, opts.workspaceRoot);
        files.add(relFile);
        const pos = positionInFile(t.filePath, t.path, fileText);

        const entry: JsonTokenEntry = {
          name:     cssName,
          rawValue: cssValue,
          refs,
          file:     relFile,
          ...(pos ? { line: pos.line } : {}),
          level:    0,   // recomputed by computeLevels once every build is in
          type:     mapDtcgTypeToCategory(dtcgType, cssName) ?? inferTokenType(cssName, rawValue),
          theme:    build.id,
          jsonPath: t.path,
          jsonFile: relFile,
          dtcgType,
          // Composites are read-only except shadows and typography, which have
          // a write path (VAR-160, VAR-159). Border follows in its own phase.
          editable: typeof original !== 'object' || original === null || dtcgType === 'shadow' || dtcgType === 'typography',
          ...(compositeFields ? { compositeFields } : {}),
        };
        tokens.push(entry);
        if (pos) { offsets.set(entry, pos.offset); }
      }
    } catch (err) {
      diagnostics.push(`Build "${build.id}" failed to compile: ${describe(err)}`);
    }
  }

  if (tokens.length === 0 && diagnostics.length === 0) {
    diagnostics.push(
      `No tokens found in ${builds.length} build${builds.length === 1 ? '' : 's'}. ` +
      `Check the token globs (varcanvas.tokens.source).`,
    );
  }

  assignDeclIndex(tokens, offsets);

  return { tokens, themes, files: [...files].sort(), diagnostics };
}

/** SD emits bare names; CSS custom properties need the leading `--`. */
function toCssName(token: TransformedTokenish): string {
  const override = cssNameOverride(token);
  if (override) { return override.startsWith('--') ? override : `--${override}`; }
  return token.name.startsWith('--') ? token.name : `--${token.name}`;
}

function toRelative(absPath: string, workspaceRoot: string): string {
  const rel = path.relative(workspaceRoot, absPath);
  return rel.startsWith('..') ? absPath : rel;
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
