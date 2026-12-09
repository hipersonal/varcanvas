// chainFilter — VAR-131: the `i` hotkey that drives the two canvas chain
// filters (ta-filter-highlight-dep and ta-filter-hideghosts) as one control.
//
// Pressing `i` walks a four-step loop:
//
//   0  off                      → 1  highlight
//   1  highlight                → 2  highlight + hide ghosts
//   2  highlight + hide ghosts  → 3  highlight
//   3  highlight                → 0  off
//
// Steps 1 and 3 are the same pair of flags but lead somewhere different — one
// turns hide-ghosts on, the other turns the highlight off — so the position in
// the loop has to be carried. It cannot be derived from the two booleans.

export interface ChainFilterState {
  highlightDeps: boolean;
  hideGhosts: boolean;
}

export const CHAIN_FILTER_HOTKEY = 'i';

/** Toast copy for the isolation lock (VAR-200). */
export const isolationToast = {
  locked:   'Isolation locked. Press ⌥I to release it.',
  unlocked: 'Isolation released.',
} as const;

export const CHAIN_FILTER_CYCLE: readonly ChainFilterState[] = [
  { highlightDeps: false, hideGhosts: false },
  { highlightDeps: true,  hideGhosts: false },
  { highlightDeps: true,  hideGhosts: true  },
  { highlightDeps: true,  hideGhosts: false },
];

/** The step after `step`, wrapping back to the start. */
export function nextChainFilterStep(step: number): number {
  const n = CHAIN_FILTER_CYCLE.length;
  return (((step + 1) % n) + n) % n;
}

/** The filter flags at `step`. Out-of-range values wrap rather than throw. */
export function chainFilterStateAt(step: number): ChainFilterState {
  const n = CHAIN_FILTER_CYCLE.length;
  return CHAIN_FILTER_CYCLE[((step % n) + n) % n];
}

/**
 * Where a pair of flags sits in the loop, used to resync after the toolbar
 * buttons are clicked directly. `highlight on, ghosts off` resolves to step 1,
 * so the next `i` press enables hide-ghosts rather than closing the loop.
 */
export function chainFilterStepOf({ highlightDeps, hideGhosts }: ChainFilterState): number {
  if (!highlightDeps) { return 0; }
  return hideGhosts ? 2 : 1;
}

/** The parts of a keyboard event the hotkey test needs. */
export interface ChainFilterKeyEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

// Typing targets are matched by tagName rather than instanceof so the check
// also holds for elements from another document (portals, iframes).
const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * True when a keydown should advance the cycle: a plain `i`, no command /
 * control / alt modifier, and not while the user is typing into a field.
 * Shift is allowed, so a capital `I` still works.
 */
export function isChainFilterHotkey(e: ChainFilterKeyEvent): boolean {
  if (e.key?.toLowerCase() !== CHAIN_FILTER_HOTKEY) { return false; }
  if (e.metaKey || e.ctrlKey || e.altKey) { return false; }
  return !isTypingTarget(e.target);
}

function isTypingTarget(raw: EventTarget | null | undefined): boolean {
  const target = raw as (Partial<HTMLElement> & { tagName?: string }) | null | undefined;
  if (!target) { return false; }
  if (target.tagName && TYPING_TAGS.has(target.tagName)) { return true; }
  return !!target.isContentEditable;
}

/** The parts of a keyboard event the lock hotkey test needs. */
export interface ChainFilterLockKeyEvent extends ChainFilterKeyEvent {
  code?: string;
}

/**
 * True for `alt-i`, which locks the isolation to what it shows now (VAR-200),
 * so clicking another token no longer re-isolates and the isolated ones can be
 * edited without interruption. On macOS, Option+i types a dead-key character,
 * not `i`, so the physical key (`code`) is matched as well as `key`.
 */
export function isChainFilterLockHotkey(e: ChainFilterLockKeyEvent): boolean {
  if (!e.altKey || e.metaKey || e.ctrlKey) { return false; }
  const isI = e.code === 'KeyI' || e.key?.toLowerCase() === CHAIN_FILTER_HOTKEY;
  return isI && !isTypingTarget(e.target);
}
