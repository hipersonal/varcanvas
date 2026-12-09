// A plain-data picture of the file's variables.
//
// The Figma API hands out live objects that only exist in the main thread.
// Everything that decides what to draw (the adapter of VAR-208), what changed
// (VAR-209) or whether an edit may be made (VAR-210) works on this snapshot
// instead, so it can run anywhere and be tested without Figma. It is JSON-safe,
// so it can also cross to the UI.
//
// Shapes follow what was observed in a real file (the VAR-204 spike, "Figma
// plugin - Variables API mapping", in the internal notes); nothing here may import
// the DOM or `figma`.

export interface SnapAlias { type: 'VARIABLE_ALIAS'; id: string }
export interface SnapColor { r: number; g: number; b: number; a?: number }
/** Easing, composed colour and anything a later API adds: kept as it came, never interpreted here. */
export type SnapOther = { [key: string]: unknown };
export type SnapValue = boolean | string | number | SnapColor | SnapAlias | SnapOther;

/** `BOOLEAN | COLOR | EASING | FLOAT | STRING | TIMING` today; a string so a new type cannot crash a read. */
export type SnapType = string;

export interface SnapMode { modeId: string; name: string }

export interface SnapCollection {
  id: string;
  name: string;
  modes: SnapMode[];
  defaultModeId: string;
  /** Roughly the order of the variables panel; groups are not accounted for. */
  variableIds: string[];
  remote: boolean;
  hiddenFromPublishing: boolean;
}

export interface SnapVariable {
  id: string;
  name: string;
  collectionId: string;
  resolvedType: SnapType;
  /** A value for every mode of the collection, keyed by mode id. */
  valuesByMode: Record<string, SnapValue>;
  scopes: string[];
  codeSyntax: Record<string, string>;
  description: string;
  remote: boolean;
  hiddenFromPublishing: boolean;
  /**
   * How var(anvas made this variable, when it did (a shades set, a spacing scale, a colour modifier):
   * the JSON kept in its shared plugin data (`PLUGIN_DATA_NAMESPACE`, `GENERATOR_KEY`), so it can be made again.
   * Left out otherwise.
   */
  generator?: string;
}

/** The plugin-data key a generated variable keeps its recipe under. */
export const GENERATOR_KEY = 'generator';
/** The plugin's namespace for shared plugin data, as the column layout uses on the document (VAR-211). */
export const PLUGIN_DATA_NAMESPACE = 'varcanvas';

export interface VariableSnapshot {
  collections: SnapCollection[];
  variables: SnapVariable[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export const isAlias = (v: unknown): v is SnapAlias =>
  isObject(v) && v.type === 'VARIABLE_ALIAS' && typeof v.id === 'string';

export const isColor = (v: unknown): v is SnapColor =>
  isObject(v) && typeof v.r === 'number' && typeof v.g === 'number' && typeof v.b === 'number';

// ── Fingerprint ──────────────────────────────────────────────────────────────

/** JSON with object keys in a fixed order, so equal data gives equal text. */
function stable(v: unknown): string {
  if (Array.isArray(v)) { return `[${v.map(stable).join(',')}]`; }
  if (isObject(v)) {
    return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** FNV-1a, 32 bit. Enough to notice a change; this is not a security hash. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * A hash of everything about the variables that can show on the canvas. The
 * Plugin API has no event for a variable changing, so the plugin polls and
 * rebuilds only when this differs (VAR-209). Variables are taken in id order, so
 * the order the API happens to list them in does not matter; a collection's own
 * `variableIds` order does, since that is what Explicit order is read from.
 */
export function fingerprintSnapshot(s: VariableSnapshot): string {
  const collections = [...s.collections].sort((a, b) => a.id.localeCompare(b.id));
  const variables = [...s.variables].sort((a, b) => a.id.localeCompare(b.id));
  return fnv1a(stable({ collections, variables }));
}
