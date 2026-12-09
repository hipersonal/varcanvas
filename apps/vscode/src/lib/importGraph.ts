// VAR-172: load order — what the browser actually resolves.
//
// Token files alone cannot say which declaration wins. That is decided by the
// order stylesheets load (@import chains, and further out, HTML link order or
// a bundler) and, on top of that, by @layer, which reorders the cascade
// without touching source order at all.
//
// Two separate facts come out of here:
//   loadOrder  — the depth-first sequence of files, as a browser would apply
//                them. Later file wins, all else equal.
//   layerOrder — the layer precedence established by the first @layer
//                statement that names them. LATER layer wins, and unlayered
//                declarations beat every layer.
//
// Pure: no fs, no vscode. Paths are workspace-relative and '/'-separated; the
// caller supplies file contents through `readFile`.

// ── Imports ─────────────────────────────────────────────────────────────────

export interface ImportRef {
  /** The raw href as written, e.g. `./tokens/base.css`. */
  href: string;
  /** Resolved workspace-relative path, or undefined when it cannot be resolved (a URL). */
  resolved?: string;
  /** `layer(name)` → name; bare `layer` → '' (anonymous); absent → undefined. */
  layer?: string;
  /** Media / supports conditions trailing the href, verbatim. */
  conditions?: string;
  /** True for http(s):// and protocol-relative hrefs — outside the workspace. */
  external: boolean;
}

const IMPORT_RE = /@import\s+([^;]+);/g;
const HREF_RE   = /^\s*(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)/;
const LAYER_RE  = /\blayer\s*(?:\(\s*([^)]*?)\s*\))?/;

/** Strip `/* … *\/` comments so their contents never parse as code. */
export function stripComments(text: string): string {
  // Replace with spaces of equal length to keep offsets (and line counts) intact.
  return text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
}

/**
 * Every `@import` in a stylesheet, in source order — which is also the order
 * the browser fetches and applies them.
 */
export function parseImports(text: string, fromFile: string): ImportRef[] {
  const clean = stripComments(text);
  const out: ImportRef[] = [];

  for (const m of clean.matchAll(IMPORT_RE)) {
    const body  = m[1];
    const href  = HREF_RE.exec(body);
    if (!href) { continue; }
    const raw   = href[2] ?? href[4] ?? '';
    const rest  = body.slice(href[0].length).trim();
    const layer = LAYER_RE.exec(rest);
    const conditions = rest.replace(LAYER_RE, '').replace(/\s+/g, ' ').trim();
    const external = /^(https?:)?\/\//.test(raw);

    out.push({
      href: raw,
      external,
      ...(external ? {} : { resolved: resolveRelative(fromFile, raw) }),
      ...(layer ? { layer: layer[1] ?? '' } : {}),
      ...(conditions ? { conditions } : {}),
    });
  }

  return out;
}

/**
 * Resolve `href` against the directory holding `fromFile`. Workspace-relative
 * in, workspace-relative out; `..` segments are collapsed, and a leading `/`
 * is treated as workspace-root-relative.
 */
export function resolveRelative(fromFile: string, href: string): string {
  const base = href.startsWith('/')
    ? []
    : fromFile.split('/').slice(0, -1);
  const parts = href.replace(/^\//, '').split('/');
  const out = [...base];

  for (const part of parts) {
    if (part === '' || part === '.') { continue; }
    if (part === '..') { out.pop(); continue; }
    out.push(part);
  }
  return out.join('/');
}

// ── Load order ──────────────────────────────────────────────────────────────

export type LoadOrderMethod = 'import-graph' | 'sd-config' | 'html' | 'user' | 'unknown';

export interface LoadOrder {
  /** Files in cascade order: earliest first, so a later entry wins. */
  files: string[];
  method: LoadOrderMethod;
  /** Import cycles found, each as the path that closed the loop. */
  cycles: string[][];
  /** Hrefs that could not be resolved to a workspace file (URLs, missing files). */
  unresolved: string[];
  /** Files imported more than once — only the first occurrence is kept. */
  duplicates: string[];
}

/**
 * Walk the `@import` graph from `entry`, depth first.
 *
 * A stylesheet's imports must precede its own rules, and an imported sheet is
 * applied where the `@import` sits — so "imports first, then the file itself"
 * is the browser's order, not an approximation of it.
 *
 * `readFile` returns undefined for a path that does not exist, which is
 * recorded as unresolved rather than thrown.
 */
export function buildLoadOrder(
  entry: string,
  readFile: (relPath: string) => string | undefined,
): LoadOrder {
  const files: string[] = [];
  const seen = new Set<string>();
  const onStack = new Set<string>();
  const cycles: string[][] = [];
  const unresolved: string[] = [];
  const duplicates: string[] = [];

  const walk = (file: string, stack: string[]): void => {
    if (onStack.has(file)) { cycles.push([...stack, file]); return; }
    if (seen.has(file)) { duplicates.push(file); return; }
    seen.add(file);
    onStack.add(file);

    const text = readFile(file);
    if (text === undefined) {
      unresolved.push(file);
      onStack.delete(file);
      return;
    }

    for (const imp of parseImports(text, file)) {
      if (imp.external || !imp.resolved) { unresolved.push(imp.href); continue; }
      walk(imp.resolved, [...stack, file]);
    }

    // The importing file's own declarations come after everything it pulled in.
    files.push(file);
    onStack.delete(file);
  };

  walk(entry, []);
  return { files, method: 'import-graph', cycles, unresolved, duplicates };
}

// ── Who imports whom ─────────────────────────────────────────────────────────

/** One `@import` between two workspace files: `from` pulls in `to`. */
export interface ImportEdge {
  from: string;
  to:   string;
  /** `layer(name)` on the import: the imported file's declarations land in that layer. */
  layer?:      string;
  /** Media / supports conditions on the import, verbatim. */
  conditions?: string;
}

/**
 * Every `@import` between workspace files reachable from `starts`, in the order
 * they are written, each pair once. The canvas draws these between file groups
 * (VAR-172): the load order says which file comes first, these say why.
 *
 * Imports of files that do not exist, and of URLs, are left out — there is
 * nothing on the canvas to join them to. Cycles stop where they close.
 */
export function importEdges(
  starts: readonly string[],
  readFile: (relPath: string) => string | undefined,
): ImportEdge[] {
  const out: ImportEdge[] = [];
  const pairs = new Set<string>();
  const seen  = new Set<string>();
  const texts = new Map<string, string | undefined>();
  const read  = (f: string) => { if (!texts.has(f)) { texts.set(f, readFile(f)); } return texts.get(f); };

  const walk = (file: string): void => {
    if (seen.has(file)) { return; }
    seen.add(file);
    const text = read(file);
    if (text === undefined) { return; }
    for (const imp of parseImports(text, file)) {
      if (imp.external || !imp.resolved || read(imp.resolved) === undefined) { continue; }
      const key = `${file}\u0000${imp.resolved}`;
      if (!pairs.has(key)) {
        pairs.add(key);
        out.push({
          from: file, to: imp.resolved,
          ...(imp.layer !== undefined ? { layer: imp.layer } : {}),
          ...(imp.conditions ? { conditions: imp.conditions } : {}),
        });
      }
      walk(imp.resolved);
    }
  };

  for (const start of starts) { walk(start); }
  return out;
}

// ── Layers ──────────────────────────────────────────────────────────────────

const LAYER_STMT_RE  = /@layer\s+([^;{]+);/g;
const LAYER_BLOCK_RE = /@layer\s+([^;{]*?)\s*\{/g;

/**
 * Layer precedence for a set of files, weakest first.
 *
 * A layer's position is fixed the first time it is named — usually by an
 * `@layer a, b, c;` statement at the top of the entry sheet, which is why
 * files are read in load order here. Layers first seen as a block are appended
 * in the order they appear. Anonymous layers are skipped: they cannot be
 * referred to, so they cannot be reordered either.
 */
export function layerOrder(
  files: string[],
  readFile: (relPath: string) => string | undefined,
): string[] {
  const order: string[] = [];
  const add = (name: string) => {
    const clean = name.trim();
    if (clean && !order.includes(clean)) { order.push(clean); }
  };

  for (const file of files) {
    const text = readFile(file);
    if (text === undefined) { continue; }
    const clean = stripComments(text);

    // Statement form first — it is the declaration of intent, and it wins
    // wherever it appears in the file.
    for (const m of clean.matchAll(LAYER_STMT_RE)) {
      for (const name of m[1].split(',')) { add(name); }
    }
    for (const m of clean.matchAll(LAYER_BLOCK_RE)) {
      if (m[1].trim()) { add(m[1]); }
    }
  }

  return order;
}

/**
 * Compare two declarations for cascade precedence. Returns a positive number
 * when `a` wins, negative when `b` does, 0 when neither outranks the other
 * (same layer and same file — source order inside the file then decides).
 *
 * Unlayered beats every layer; among layers, the later one in `layers` wins;
 * among equals, the later file wins.
 */
export function comparePrecedence(
  a: { fileIndex: number; layer?: string },
  b: { fileIndex: number; layer?: string },
  layers: string[],
): number {
  // Unlayered wins outright. An anonymous layer IS layered — it just cannot be
  // named, so its exact position is unknowable here; rank it weakest rather
  // than mistake it for unlayered. A named layer missing from `layers` (never
  // declared anywhere we read) lands in the same place.
  const rank = (d: { layer?: string }) => {
    if (d.layer === undefined) { return Number.MAX_SAFE_INTEGER; }
    if (d.layer === '') { return -1; }
    const i = layers.indexOf(d.layer);
    return i === -1 ? -1 : i;
  };

  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) { return ra - rb; }
  return a.fileIndex - b.fileIndex;
}

// ── Ordering a known file set ───────────────────────────────────────────────

/**
 * Put a workspace's token files in cascade order.
 *
 * The import graph from the source of truth is the only place that order is
 * actually written down. Files the chain never reaches — a stylesheet the app
 * pulls in through a bundler, say — are not something we can derive, so they
 * are sorted folder-then-alphabetically, placed first (the derived part stays
 * contiguous and keeps last-wins), and the method is downgraded to 'unknown'
 * so callers never present a guess as a fact.
 */
export function orderKnownFiles(
  knownFiles: string[],
  sourceOfTruth: string | undefined,
  readFile: (relPath: string) => string | undefined,
): { fileOrder: string[]; method: LoadOrderMethod; layers: string[] } {
  const byFolderThenName = (a: string, b: string) => {
    const da = a.slice(0, a.lastIndexOf('/') + 1);
    const db = b.slice(0, b.lastIndexOf('/') + 1);
    return da === db ? a.localeCompare(b) : da.localeCompare(db);
  };

  if (!sourceOfTruth || !knownFiles.includes(sourceOfTruth)) {
    return { fileOrder: [...knownFiles].sort(byFolderThenName), method: 'unknown', layers: [] };
  }

  const order   = buildLoadOrder(sourceOfTruth, readFile);
  const known   = new Set(knownFiles);
  const chained = order.files.filter(f => known.has(f));
  const inChain = new Set(chained);
  const rest    = knownFiles.filter(f => !inChain.has(f)).sort(byFolderThenName);

  return {
    fileOrder: [...rest, ...chained],
    method:    rest.length > 0 ? 'unknown' : 'import-graph',
    layers:    layerOrder(order.files, readFile),
  };
}

/**
 * A derived file order is only as good as what it was derived from. When
 * nothing could be derived (`unknown`: no entry file to follow, no config
 * globs that matched) and the saved order lists exactly the files there are, the
 * saved one stands, so the order the user last saw survives a reload (VAR-127).
 * A derived order always wins over it, so editing an `@import` chain or a
 * `source` array reorders the columns on the next rebuild.
 */
export function keepSavedOrder(
  derived: { fileOrder: string[]; method: LoadOrderMethod },
  saved: readonly string[],
): { fileOrder: string[]; method: LoadOrderMethod } {
  if (derived.method !== 'unknown' || saved.length !== derived.fileOrder.length) { return derived; }
  const known = new Set(derived.fileOrder);
  return saved.every(f => known.has(f)) ? { fileOrder: [...saved], method: derived.method } : derived;
}
