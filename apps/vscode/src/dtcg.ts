// DTCG 2025.10 adapter for var(anvas.
// Spec: https://design-tokens.github.io/community-group/format/
//
// Two jobs, both in the CSS-source-of-truth → JSON direction:
//
//   toDtcg              export a CSS-derived token graph as a DTCG document.
//                       Path is derived by splitting the CSS name on `-`, with
//                       $extensions.net.lonko.varcanvas.cssName carrying the
//                       original name so the split is never load-bearing.
//   indexTokenPositions record where each token sits in its source file.
//
// Reading tokens *out* of DTCG JSON is not done here — that direction cannot be
// served by splitting names, because `name/kebab` joins a path into a name and
// the join is not invertible (`--font-h1-line-height` splits into four segments
// where the real path has three). src/lib/sdReader.ts runs Style Dictionary to
// get the path→name direction right; this module supplies the byte offsets SD
// does not report.
//
// Colour conversion is isolated behind hexToComponents / componentsToHex so
// the colour library from TOK-4 can drop in without touching the adapter.

import * as jsonc from 'jsonc-parser';
import type { TokenEntry, TflowCollection } from './tokenParser';
export type { TflowCollection };
import { hexToComponents, componentsToHex, type ColorComponents } from './color';

// ── DTCG value types ───────────────────────────────────────────────────────

export type { ColorComponents };

export interface DtcgColorValue {
  colorSpace: string;
  components: [number, number, number];
  alpha: number;
  hex: string;
}

export interface DtcgDimensionValue {
  value: number;
  unit: 'px' | 'rem';
}

export type DtcgValue = DtcgColorValue | DtcgDimensionValue | string;

export interface DtcgToken {
  $value: DtcgValue;
  $type?: string;
  $extensions?: Record<string, unknown>;
  // SD-v3 legacy fallback keys (tolerated on import)
  value?: DtcgValue;
  type?: string;
}

export interface DtcgGroup {
  $type?:       string;
  $extensions?: Record<string, unknown>;
  [key: string]: DtcgToken | DtcgGroup | string | Record<string, unknown> | undefined;
}

// ── var(anvas $extensions metadata (TOK-10) ───────────────────────────────
//
// Written at document root level — not per-token — to avoid duplication.
// Rule: only data with no DTCG standard equivalent is stored here.
// Third-party namespaces present on import are preserved untouched on export.
//
// Namespace migration: reads accept either the current key or the legacy
// `net.lonko.tokenflow` one (from before the varCanvas rename), so token
// files already tagged by an older version of the extension keep resolving.
// Writes always use the current key — extractOtherExtensions strips the
// legacy key too, so a document's first re-export migrates it in place.

export interface TflowMeta {
  schemaVersion: number;                // increment on breaking layout changes
  tiers:         Record<string, string>; // depth band → label, e.g. {"0":"Primitive"}
  collections:   TflowCollection[];
  /** TOK-35: per-token tier overrides, e.g. { "--button-color": 2 }. */
  overrides?:    Record<string, number>;
}

const DEFAULT_TIERS: Record<string, string> = {
  '0': 'Primitive',
  '1': 'Semantic',
  '2': 'Component',
};

const TFLOW_NS        = 'net.lonko.varcanvas';
const TFLOW_NS_LEGACY  = 'net.lonko.tokenflow';

/** Read the var(anvas metadata block from a DTCG document root (if present). */
export function readDtcgMeta(doc: DtcgGroup): TflowMeta | null {
  const ext = doc.$extensions?.[TFLOW_NS] ?? doc.$extensions?.[TFLOW_NS_LEGACY];
  if (!ext || typeof ext !== 'object') { return null; }
  const m = ext as Record<string, unknown>;
  return {
    schemaVersion: typeof m.schemaVersion === 'number' ? m.schemaVersion : 1,
    tiers:         (m.tiers as Record<string, string>) ?? { ...DEFAULT_TIERS },
    collections:   (m.collections as TflowCollection[]) ?? [],
    overrides:     (m.overrides as Record<string, number> | undefined),
  };
}

/** Extract every $extensions namespace that is NOT var(anvas's (current or legacy). */
export function extractOtherExtensions(doc: DtcgGroup): Record<string, unknown> {
  const ext = doc.$extensions ?? {};
  return Object.fromEntries(
    Object.entries(ext).filter(([k]) => k !== TFLOW_NS && k !== TFLOW_NS_LEGACY),
  );
}

// ── Colour helpers — backed by culori (TOK-27) ────────────────────────────

export { hexToComponents, componentsToHex };

// ── Path helpers ───────────────────────────────────────────────────────────

function cssNameToPath(cssName: string): string[] {
  return cssName.replace(/^--/, '').split('-').filter(Boolean);
}

function isSinglePureRef(rawValue: string): boolean {
  return /^var\(\s*--[\w-]+\s*\)$/.test(rawValue.trim());
}

// ── Value conversion ───────────────────────────────────────────────────────

function parseColorValue(rawValue: string): DtcgColorValue | null {
  const v = rawValue.trim();
  const parsed = hexToComponents(v);
  if (!parsed) return null;
  const hex = v.length > 7 ? v.slice(0, 7) : v; // strip alpha from hex field
  return { ...parsed, hex };
}

function parseDimensionValue(rawValue: string): DtcgDimensionValue | null {
  const m = rawValue.trim().match(/^(-?[\d.]+)(px|rem)$/);
  if (!m) return null;
  return { value: parseFloat(m[1]), unit: m[2] as 'px' | 'rem' };
}

// ── toDtcg ────────────────────────────────────────────────────────────────

export interface ToDtcgOptions {
  /** var(anvas metadata to embed at root $extensions (omit to use defaults). */
  meta?:            Partial<TflowMeta>;
  /** Other vendors' $extensions namespaces to preserve at root (from extractOtherExtensions). */
  otherExtensions?: Record<string, unknown>;
}

export function toDtcg(tokens: TokenEntry[], opts: ToDtcgOptions = {}): DtcgGroup {
  // Build CSS name → DTCG path map first so reference values can be resolved.
  const pathMap = new Map<string, string[]>(
    tokens.map(t => [t.name, cssNameToPath(t.name)]),
  );

  const doc: DtcgGroup = {};

  for (const t of tokens) {
    const path  = pathMap.get(t.name)!;

    // ── Compute $value ─────────────────────────────────────────────────────
    let dtcgValue: DtcgValue;
    if (isSinglePureRef(t.rawValue) && t.refs.length === 1) {
      const refPath = pathMap.get(t.refs[0]);
      dtcgValue = refPath
        ? `{${refPath.join('.')}}`
        : t.rawValue; // ref to unknown token — keep raw
    } else if (t.type === 'color') {
      dtcgValue = parseColorValue(t.rawValue) ?? t.rawValue;
    } else if (t.type === 'spacing') {
      dtcgValue = parseDimensionValue(t.rawValue) ?? t.rawValue;
    } else {
      dtcgValue = t.rawValue;
    }

    // ── Compute $type (omit for text and unknown) ──────────────────────────
    let dtcgType: string | undefined;
    if (t.type === 'color')   dtcgType = 'color';
    else if (t.type === 'spacing') dtcgType = 'dimension';
    // 'text' and undefined → omit $type per spec

    const tokenEntry: DtcgToken = {
      $value: dtcgValue,
      ...(dtcgType ? { $type: dtcgType } : {}),
      $extensions: { [TFLOW_NS]: { cssName: t.name } },
    };

    setNestedPath(doc, path, tokenEntry);
  }

  // ── Root-level $extensions (TOK-10 / TOK-35) ──────────────────────────────
  const tflowBlock: TflowMeta = {
    schemaVersion: 1,
    tiers:         opts.meta?.tiers       ?? { ...DEFAULT_TIERS },
    collections:   opts.meta?.collections ?? [],
    ...(opts.meta?.overrides && Object.keys(opts.meta.overrides).length > 0
      ? { overrides: opts.meta.overrides }
      : {}),
  };
  doc.$extensions = {
    ...(opts.otherExtensions ?? {}),
    [TFLOW_NS]: tflowBlock,
  };

  return doc;
}

// ── Source position index ─────────────────────────────────────────────────
//
// Style Dictionary tells us which *file* a token came from, but not where in it.
// Everything that has to point at a token in the editor — go-to-definition,
// hover, rename, and the surgical `$value` edits the write-back path makes —
// needs a byte range. So a second, parser-level pass over the same files records
// where each DTCG path sits, and the two are joined on `path.join('.')`.
//
// jsonc-parser is used rather than JSON.parse because it keeps offsets and
// tolerates comments and trailing commas, which token files in the wild have.

export interface TokenPosition {
  /** Workspace-relative file this token is declared in. */
  file: string;
  /** DTCG path within the file, e.g. ["font","h1","line-height"]. */
  path: string[];
  /** 0-based line of the token's key. */
  line: number;
  /** 0-based column of the token's key. */
  column: number;
  /** Byte offset and length of the whole `"key": { … }` property. */
  offset: number;
  length: number;
  /** Byte offset and length of the `$value` node, for a minimal replacement. */
  valueOffset?: number;
  valueLength?: number;
}

/** Key for the merged index: one file's token path is only unique within it. */
export function positionKey(file: string, tokenPath: string[]): string {
  return `${file}::${tokenPath.join('.')}`;
}

/** Cumulative offsets of each line start, for turning an offset into line/column. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') { starts.push(i + 1); }
  }
  return starts;
}

function positionAt(starts: number[], offset: number): { line: number; column: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] <= offset) { lo = mid; } else { hi = mid - 1; }
  }
  return { line: lo, column: offset - starts[lo] };
}

/**
 * Index every token declared in one DTCG document by its path.
 *
 * A node counts as a token when it carries `$value` (or the SD-v3 legacy
 * `value`); anything else is a group and is descended into. `$`-prefixed keys
 * are metadata and never form part of a path.
 */
export function indexTokenPositions(text: string, file: string): Map<string, TokenPosition> {
  const out = new Map<string, TokenPosition>();
  let root: jsonc.Node | undefined;
  try {
    root = jsonc.parseTree(text);
  } catch {
    return out;
  }
  if (!root) { return out; }

  const starts = lineStarts(text);

  const walk = (node: jsonc.Node, tokenPath: string[]): void => {
    if (node.type !== 'object' || !node.children) { return; }

    for (const property of node.children) {
      if (property.type !== 'property' || !property.children) { continue; }
      const [keyNode, valueNode] = property.children;
      if (!keyNode || !valueNode || typeof keyNode.value !== 'string') { continue; }
      const key = keyNode.value;
      if (key.startsWith('$')) { continue; }
      if (valueNode.type !== 'object') { continue; }

      const valueProp = findProperty(valueNode, '$value') ?? findProperty(valueNode, 'value');
      const nextPath = [...tokenPath, key];

      if (valueProp) {
        const { line, column } = positionAt(starts, keyNode.offset);
        const valueTarget = valueProp.children?.[1];
        out.set(nextPath.join('.'), {
          file,
          path: nextPath,
          line,
          column,
          offset: property.offset,
          length: property.length,
          ...(valueTarget
            ? { valueOffset: valueTarget.offset, valueLength: valueTarget.length }
            : {}),
        });
        // A token is a leaf: DTCG forbids nesting tokens inside tokens.
        continue;
      }

      walk(valueNode, nextPath);
    }
  };

  walk(root, []);
  return out;
}

function findProperty(objectNode: jsonc.Node, name: string): jsonc.Node | undefined {
  return objectNode.children?.find(
    child => child.type === 'property' && child.children?.[0]?.value === name,
  );
}

/**
 * Merge per-file indexes into one lookup keyed by `file::a.b.c`, so a path that
 * appears in both the light and dark files resolves to the right declaration.
 */
export function buildPositionIndex(
  files: Array<{ file: string; text: string }>,
): Map<string, TokenPosition> {
  const merged = new Map<string, TokenPosition>();
  for (const { file, text } of files) {
    for (const [, pos] of indexTokenPositions(text, file)) {
      merged.set(positionKey(file, pos.path), pos);
    }
  }
  return merged;
}

// ── Internal helpers ───────────────────────────────────────────────────────

function isTokenNode(v: unknown): v is DtcgToken {
  return (
    typeof v === 'object' && v !== null &&
    ('$value' in v || 'value' in v)    // DTCG 2025.10 or SD-v3 legacy
  );
}

// Insert a token at a nested path in the document.
// Conflict strategy: if a path segment is already a token (has $value), the
// remaining path segments are joined with underscores into a single key.
function setNestedPath(doc: Record<string, unknown>, path: string[], value: unknown): void {
  if (path.length === 0) return;
  let node: Record<string, unknown> = doc;

  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    const existing = node[key];

    if (existing === undefined || existing === null) {
      node[key] = {};
    } else if (typeof existing !== 'object' || isTokenNode(existing)) {
      // Conflict: key already holds a token. Flatten remaining path.
      const flatKey = path.slice(i).join('_');
      node[flatKey] = value;
      return;
    }
    node = node[key] as Record<string, unknown>;
  }

  const last = path[path.length - 1];
  // If the last key is already a non-empty group, use a suffixed key.
  const existing = node[last];
  if (existing !== undefined && typeof existing === 'object' && !isTokenNode(existing)) {
    node[`${last}_token`] = value;
  } else {
    node[last] = value;
  }
}
