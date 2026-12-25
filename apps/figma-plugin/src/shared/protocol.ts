// What the plugin's two halves say to each other.
//
// A Figma plugin is two programs: the main thread, which can reach the file
// but has no DOM, and the UI in an iframe, which has a DOM but cannot reach
// the file. They only talk through messages, so this file is the contract.
//
// Placeholder for the typed host protocol of VAR-207: it holds the handshake,
// window control and the file's graph (VAR-208), and grows into the full canvas ⇄
// host message set there. Nothing here may import the DOM or the `figma` API, so
// both sides can.

import type { TokenGraph } from '@varcanvas/token-model/tokenParser';

export const PROTOCOL_VERSION = 1;

// ── The plugin window ────────────────────────────────────────────────────────
//
// A Figma plugin window has no resize handle of its own. The UI draws one and
// asks the main thread, which alone can call `figma.ui.resize`, to change the
// size; the limits live here so both sides keep to the same ones.

export interface WindowSize { width: number; height: number }
export const WINDOW_DEFAULT: WindowSize = { width: 960, height: 640 };
export const WINDOW_LIMITS = { minWidth: 480, minHeight: 320, maxWidth: 2400, maxHeight: 1600 } as const;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** A requested size, brought inside the limits so a bad message cannot make the window unusable. */
export function clampWindowSize(width: number, height: number): WindowSize {
  return {
    width:  clamp(width,  WINDOW_LIMITS.minWidth,  WINDOW_LIMITS.maxWidth),
    height: clamp(height, WINDOW_LIMITS.minHeight, WINDOW_LIMITS.maxHeight),
  };
}

/** What was remembered of the preferences, keeping only what is usable. Anything can be in storage. */
export function restorePreferences(saved: unknown): Partial<PluginPreferences> {
  const s = saved as { maxZoom?: unknown } | null | undefined;
  return typeof s?.maxZoom === 'number' && Number.isFinite(s.maxZoom) && s.maxZoom > 0 ? { maxZoom: s.maxZoom } : {};
}

/** The size the window was last left at, when what was stored is usable; the default otherwise. */
export function restoreWindowSize(saved: unknown): WindowSize {
  const s = saved as { width?: unknown; height?: unknown } | null | undefined;
  return typeof s?.width === 'number' && typeof s?.height === 'number' && Number.isFinite(s.width) && Number.isFinite(s.height)
    ? clampWindowSize(s.width, s.height)
    : { ...WINDOW_DEFAULT };
}

/** The commands in the manifest's `menu`; Figma passes the one that was run as `figma.command`. */
export const COMMANDS = { open: 'open', resetSize: 'reset-size' } as const;

/** The size to open at: the default when the person ran "Reset window size", the remembered one otherwise. */
export function initialWindowSize(command: string | undefined, saved: unknown): WindowSize {
  return command === COMMANDS.resetSize ? { ...WINDOW_DEFAULT } : restoreWindowSize(saved);
}

/**
 * The types a variable can be remapped to: the ones a card can edit. Figma cannot change the type of a variable, so a
 * remap makes another one in its place (see `retype` in main/variables/write.ts).
 */
export const REMAP_TYPES = ['COLOR', 'FLOAT', 'STRING'] as const;
export type RemapType = typeof REMAP_TYPES[number];

/**
 * How a generator made a variable: a shades set, a spacing scale, a colour modifier. Figma has no such
 * thing, so the plugin keeps it on each variable it made (in plugin data), to make them again as they
 * were. The main thread stores it and hands it back; only the UI reads what is inside.
 */
export interface GeneratorRecord {
  kind: 'shades' | 'spacing' | 'modifier';
  [key: string]: unknown;
}
export const GENERATOR_KINDS = ['shades', 'spacing', 'modifier'] as const;

/** One step of a generated set: `500` and its value, as a card would show it (`#1683ff`, `16`). */
export interface SetStep { step: number; value: string }

/**
 * An edit made on the canvas, in the canvas's own terms: a card is named by its CSS
 * name, and a mode by the theme it is drawn as (left out for the base). The main
 * thread finds the Figma variable and mode behind them, and decides whether the
 * edit may be made. Each edit is one undo step.
 *
 * There is no reorder: the Plugin API cannot change the order of variables, so the
 * canvas keeps its own (VAR-211).
 */
export type Edit =
  /** A value in one mode. A value written `var(--other)` makes the variable an alias of that one. */
  | { kind: 'value'; name: string; theme?: string; value: string }
  /** Replace an alias with the value it resolves to. */
  | { kind: 'unlink'; name: string; theme?: string }
  /** Rename. Only the last part of the name changes; the group stays. Aliases follow, since they point at ids. */
  | { kind: 'rename'; name: string; newName: string }
  /** A new variable in a collection (the first one when none is named), with this value in every mode. */
  | { kind: 'create'; name: string; value: string; collection?: string }
  /** A new, empty collection (one mode), which the canvas shows as a new column. */
  | { kind: 'createCollection'; name: string }
  | { kind: 'duplicate'; name: string }
  /** Make the variable another type, in its place, with the same name. Each mode keeps its value where it still fits. */
  | { kind: 'remap'; name: string; to: RemapType }
  /** Delete variables, together, as one step. */
  | { kind: 'delete'; names: string[] }
  /**
   * A generated set, as new variables named `prefix/step` (`shade-brand/500`) in a collection (the first one when
   * none is named), each with its value in every mode. Each keeps `generator`.
   */
  | { kind: 'createSet'; prefix: string; collection?: string; steps: SetStep[]; generator: GeneratorRecord }
  /**
   * A set made again: each variable of the set (`prefix`, its CSS name: `--shade-brand`) takes the step nearest its
   * own, and steps it does not have yet are added beside them. None is renamed or deleted, so no link breaks.
   * `theme` is the card's: a themed card makes that mode again; the base card, the modes no theme overrides.
   */
  | { kind: 'regenerateSet'; prefix: string; theme?: string; steps: SetStep[]; generator: GeneratorRecord }
  /**
   * A colour made from another (`rgb(from var(--brand) r g b / 40%)`): Figma cannot hold the recipe, so the
   * colour it gives is written in each mode, worked out from the source's value in that mode, and the recipe kept.
   */
  | { kind: 'createModifier'; name: string; collection?: string; modifier: string };

/**
 * What the person has chosen in Preferences. Kept per user, on this machine (not in the file), so it
 * follows them from file to file. The UI keeps each to its own limits; this is only the shape.
 */
export interface PluginPreferences {
  /** Maximum zoom, in percent. */
  maxZoom: number;
}

/** UI → main thread. */
export type UiMessage =
  | { type: 'ready'; protocol: number }
  /** The preferences were changed; remember them. */
  | { type: 'savePreferences'; preferences: PluginPreferences }
  | { type: 'resize'; width: number; height: number }
  | { type: 'close' }
  | { type: 'edit'; edit: Edit };

/** Main thread → UI. */
export type MainMessage =
  /** `preferences` is what was remembered, and what it holds of them; left out when nothing was. */
  | { type: 'init'; protocol: number; pluginVersion: string; fileName: string; editorType: string; preferences?: Partial<PluginPreferences> }
  /**
   * The file's variables as the token graph the canvas draws. Sent after `ready`. `generators` is how each
   * generated variable was made, by its CSS name; left out when none was.
   */
  | { type: 'graph'; graph: TokenGraph; generators?: Record<string, GeneratorRecord> }
  /** The variables could not be read; `message` says why, in words for the person. */
  | { type: 'readFailed'; message: string }
  /** An edit was not made, and the file is as it was. `message` says why, in words for the person. */
  | { type: 'editFailed'; message: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isSize   = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Anything can arrive in `onmessage`; only a well-formed message gets through. */
export function isUiMessage(v: unknown): v is UiMessage {
  if (!isObject(v)) { return false; }
  switch (v.type) {
    case 'ready':  return typeof v.protocol === 'number';
    case 'savePreferences': return isObject(v.preferences) && isSize(v.preferences.maxZoom);
    case 'resize': return isSize(v.width) && isSize(v.height);
    case 'close':  return true;
    case 'edit':   return isEdit(v.edit);
    default:       return false;
  }
}

const isString = (v: unknown): v is string => typeof v === 'string';
const optionalString = (v: unknown) => v === undefined || isString(v);

const isSteps = (v: unknown): v is SetStep[] =>
  Array.isArray(v) && v.length > 0
  && v.every(s => isObject(s) && typeof s.step === 'number' && Number.isFinite(s.step) && isString(s.value));
const isGenerator = (v: unknown): v is GeneratorRecord =>
  isObject(v) && GENERATOR_KINDS.some(k => k === v.kind);

/** The shape of an edit; whether it can be made is the main thread's to judge. */
export function isEdit(v: unknown): v is Edit {
  if (!isObject(v)) { return false; }
  switch (v.kind) {
    case 'value':     return isString(v.name) && optionalString(v.theme) && isString(v.value);
    case 'unlink':    return isString(v.name) && optionalString(v.theme);
    case 'rename':    return isString(v.name) && isString(v.newName);
    case 'create':    return isString(v.name) && isString(v.value) && optionalString(v.collection);
    case 'createCollection': return isString(v.name);
    case 'duplicate': return isString(v.name);
    case 'remap':     return isString(v.name) && REMAP_TYPES.some(t => t === v.to);
    case 'delete':    return Array.isArray(v.names) && v.names.length > 0 && v.names.every(isString);
    case 'createSet':     return isString(v.prefix) && optionalString(v.collection) && isSteps(v.steps) && isGenerator(v.generator);
    case 'regenerateSet': return isString(v.prefix) && optionalString(v.theme) && isSteps(v.steps) && isGenerator(v.generator);
    case 'createModifier': return isString(v.name) && optionalString(v.collection) && isString(v.modifier);
    default:          return false;
  }
}

const isGraph = (v: unknown): v is TokenGraph =>
  isObject(v) && Array.isArray(v.tokens) && Array.isArray(v.collections) && Array.isArray(v.files);

export function isMainMessage(v: unknown): v is MainMessage {
  if (!isObject(v)) { return false; }
  switch (v.type) {
    case 'init':
      return typeof v.protocol === 'number' && typeof v.pluginVersion === 'string'
        && typeof v.fileName === 'string' && typeof v.editorType === 'string'
        && (v.preferences === undefined || isObject(v.preferences));
    case 'graph':      return isGraph(v.graph);
    case 'readFailed':
    case 'editFailed': return typeof v.message === 'string';
    default:           return false;
  }
}
