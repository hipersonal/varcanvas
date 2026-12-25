// The sidecar file (`varcanvas.meta.json`): what the panel remembers about a
// project that its token files cannot say.
//
// The file used to be rewritten whole from in-memory fields, which silently
// dropped any key this build did not know — so opening a project with a newer
// or older build lost whatever the other one stored. `splitSidecar` keeps the
// unknown keys and `mergeSidecar` writes them back.
//
// Pure: no vscode, no fs.

import { normaliseGeneratorParams, normaliseSeedColour, type ConverterState, type SetRef, type SidecarConverter } from './converters';

/** Every key this build reads and writes itself. */
export const KNOWN_SIDECAR_KEYS = [
  'tierOverrides', 'typeOverrides', 'collections', 'dissolvedCollections',
  'sourceOfTruth', 'sourceMode', 'activeTheme',
  'fileOrder', 'fileOrderMethod', 'excludedFiles', 'extraFiles',
  'converters', 'dismissedConverters', 'columns', 'sidebarFilesHeight',
  'expandedCollections', 'collapsedComposites', 'collapsedFileGroups', 'activeVariants', 'pinnedTokens',
  'unlinkedMembers', 'stealthMode', 'gitignoreAdded',
] as const;

const KNOWN = new Set<string>(KNOWN_SIDECAR_KEYS);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Split a parsed sidecar into the keys this build owns and the ones it must carry through. */
export function splitSidecar(parsed: unknown): { known: Record<string, unknown>; extra: Record<string, unknown> } {
  const known: Record<string, unknown> = {};
  const extra: Record<string, unknown> = {};
  if (!isObject(parsed)) { return { known, extra }; }
  for (const [key, value] of Object.entries(parsed)) { (KNOWN.has(key) ? known : extra)[key] = value; }
  return { known, extra };
}

/** The sidecar as written: carried-through keys first, then ours. */
export function mergeSidecar(known: Record<string, unknown>, extra: Record<string, unknown>): string {
  return JSON.stringify({ ...extra, ...known }, null, 2);
}

// ── Converters ───────────────────────────────────────────────────────────────

export function normaliseRef(raw: unknown): SetRef | undefined {
  if (!isObject(raw) || typeof raw.prefix !== 'string' || raw.prefix === '') { return undefined; }
  return {
    prefix: raw.prefix,
    ...(typeof raw.scope === 'string' ? { scope: raw.scope } : {}),
    ...(typeof raw.theme === 'string' ? { theme: raw.theme } : {}),
    ...(typeof raw.layer === 'string' ? { layer: raw.layer } : {}),
  };
}

/** The converters in a sidecar, with anything malformed dropped rather than trusted. */
export function normaliseConverters(raw: unknown): SidecarConverter[] {
  if (!Array.isArray(raw)) { return []; }
  const out: SidecarConverter[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObject(item) || typeof item.id !== 'string') { continue; }
    // A colour-ramp generator (VAR-33) reads a seed token and writes a set. As
    // with a reversal an end may be missing, but a malformed one is not trusted.
    if (item.kind === 'generator') {
      const target = normaliseRef(item.target);
      const seed   = typeof item.seed === 'string' && /^--[\w-]+$/.test(item.seed) ? item.seed : undefined;
      const seedColour = seed ? undefined : normaliseSeedColour(item.seedColour);
      const seedSync = seed ? normaliseSeedColour(item.seedSync) : undefined;
      if (seen.has(item.id)) { continue; }
      seen.add(item.id);
      out.push({
        id: item.id, kind: 'generator',
        ...(seed ? { seed } : {}), ...(seedSync ? { seedSync } : {}), ...(seedColour ? { seedColour } : {}), ...(target ? { target } : {}),
        params: normaliseGeneratorParams(item.params),
        origin: item.origin === 'detected' ? 'detected' : 'user',
        live: item.live !== false,
        ...(item.paused === true ? { paused: true } : {}),
        ...(typeof item.sync === 'string' ? { sync: item.sync } : {}),
      });
      continue;
    }
    if (item.kind !== 'setReversal') { continue; }
    // An end may be missing (a converter waiting for a set), but one that is
    // present and malformed is not trusted: it is treated as not attached.
    const source = normaliseRef(item.source);
    const target = normaliseRef(item.target);
    if (seen.has(item.id)) { continue; }
    seen.add(item.id);
    out.push({
      id: item.id, kind: 'setReversal',
      ...(source ? { source } : {}), ...(target ? { target } : {}),
      params: { mode: 'steps' },
      origin: item.origin === 'user' ? 'user' : 'detected',
      live: item.live !== false,
      ...(item.paused === true ? { paused: true } : {}),
      ...(typeof item.sync === 'string' ? { sync: item.sync } : {}),
    });
  }
  return out;
}

export function normaliseDismissed(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string'))] : [];
}

/** What to write for the converter keys. Empty lists are left out of the file. */
export function converterFields(state: ConverterState): Record<string, unknown> {
  return {
    ...(state.converters.length > 0 ? { converters: state.converters } : {}),
    ...(state.dismissed.length  > 0 ? { dismissedConverters: state.dismissed } : {}),
  };
}

// ── Sidebar layout ───────────────────────────────────────────────────────────

/** Smallest the FILES list may be dragged to (px) — about one row. */
export const SIDEBAR_FILES_MIN = 40;

/**
 * The height the user dragged the FILES list to, in px. Anything that is not a
 * finite positive number is dropped, so a hand-edited or corrupt sidecar falls
 * back to the default layout instead of collapsing the list.
 */
export function normaliseSidebarFilesHeight(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) { return undefined; }
  return Math.max(SIDEBAR_FILES_MIN, Math.round(raw));
}

// ── Fold state ───────────────────────────────────────────────────────────────

/**
 * A list of node ids, de-duplicated, with anything that is not a non-empty string
 * dropped. Used for the sets the user opened and the effect cards they folded
 * (VAR-200), so a hand-edited sidecar cannot put junk into the canvas state.
 */
export function normaliseIdList(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && x !== ''))] : [];
}

/**
 * What to write for the fold-state keys. Empty lists are left out of the file. `groups` are
 * the file groups folded in an Explicit column (VAR-128), each as `<column id>|<file>`.
 */
export function foldStateFields(state: { expanded: string[]; collapsed: string[]; groups?: string[] }): Record<string, unknown> {
  return {
    ...(state.expanded.length  > 0 ? { expandedCollections: state.expanded  } : {}),
    ...(state.collapsed.length > 0 ? { collapsedComposites: state.collapsed } : {}),
    ...((state.groups?.length ?? 0) > 0 ? { collapsedFileGroups: state.groups } : {}),
  };
}

/**
 * The saved file order: workspace-relative paths, each once, in the order given.
 * Anything else in the array is dropped rather than trusted.
 */
export function normaliseFileOrder(raw: unknown): string[] {
  if (!Array.isArray(raw)) { return []; }
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== 'string') { continue; }
    const p = v.trim().replace(/\\/g, '/');
    if (p === '' || p.startsWith('/') || /^[A-Za-z]:/.test(p) || out.includes(p)) { continue; }
    out.push(p);
  }
  return out;
}
