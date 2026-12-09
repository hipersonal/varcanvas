import { describe, it, expect } from 'vitest';
import {
  CHAIN_FILTER_CYCLE,
  chainFilterStateAt,
  chainFilterStepOf,
  isChainFilterHotkey,
  isChainFilterLockHotkey,
  nextChainFilterStep,
} from './chainFilter';

/** Walk the loop from `step`, collecting the flags after each press. */
const press = (times: number, step = 0) => {
  const seen = [];
  for (let i = 0; i < times; i++) {
    step = nextChainFilterStep(step);
    seen.push(chainFilterStateAt(step));
  }
  return seen;
};

describe('chainFilter — the `i` cycle', () => {
  it('walks off → highlight → highlight + hide ghosts → highlight → off', () => {
    expect(press(4)).toEqual([
      { highlightDeps: true,  hideGhosts: false },
      { highlightDeps: true,  hideGhosts: true  },
      { highlightDeps: true,  hideGhosts: false },
      { highlightDeps: false, hideGhosts: false },
    ]);
  });

  it('returns to the start on the fifth press', () => {
    expect(press(5)[4]).toEqual({ highlightDeps: true, hideGhosts: false });
  });

  it('never turns hide ghosts on without the chain highlight', () => {
    for (const state of CHAIN_FILTER_CYCLE) {
      if (state.hideGhosts) { expect(state.highlightDeps).toBe(true); }
    }
  });

  it('separates the two steps that share the same flags', () => {
    // Steps 1 and 3 look identical; only their next step tells them apart.
    expect(chainFilterStateAt(1)).toEqual(chainFilterStateAt(3));
    expect(chainFilterStateAt(nextChainFilterStep(1))).toEqual({ highlightDeps: true, hideGhosts: true });
    expect(chainFilterStateAt(nextChainFilterStep(3))).toEqual({ highlightDeps: false, hideGhosts: false });
  });

  it('wraps out-of-range steps instead of throwing', () => {
    expect(chainFilterStateAt(4)).toEqual(chainFilterStateAt(0));
    expect(chainFilterStateAt(-1)).toEqual(chainFilterStateAt(3));
    expect(nextChainFilterStep(3)).toBe(0);
  });
});

describe('chainFilterStepOf — resyncing after a button click', () => {
  it('maps both flags off to the start of the loop', () => {
    expect(chainFilterStepOf({ highlightDeps: false, hideGhosts: false })).toBe(0);
  });

  it('maps highlight-only to the step before hide ghosts, so `i` enables it next', () => {
    const step = chainFilterStepOf({ highlightDeps: true, hideGhosts: false });
    expect(chainFilterStateAt(nextChainFilterStep(step))).toEqual({ highlightDeps: true, hideGhosts: true });
  });

  it('maps both on to the step whose next press clears hide ghosts', () => {
    const step = chainFilterStepOf({ highlightDeps: true, hideGhosts: true });
    expect(chainFilterStateAt(nextChainFilterStep(step))).toEqual({ highlightDeps: true, hideGhosts: false });
  });

  it('treats a stale hide-ghosts flag as off when the highlight is off', () => {
    expect(chainFilterStepOf({ highlightDeps: false, hideGhosts: true })).toBe(0);
  });
});

describe('isChainFilterHotkey', () => {
  it('accepts a plain i', () => {
    expect(isChainFilterHotkey({ key: 'i' })).toBe(true);
  });

  it('accepts a capital I, so Shift does not break it', () => {
    expect(isChainFilterHotkey({ key: 'I' })).toBe(true);
  });

  it('ignores other keys', () => {
    expect(isChainFilterHotkey({ key: 'a' })).toBe(false);
  });

  it.each(['metaKey', 'ctrlKey', 'altKey'] as const)('ignores i with %s held', (mod) => {
    expect(isChainFilterHotkey({ key: 'i', [mod]: true })).toBe(false);
  });

  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('ignores i while typing in %s', (tagName) => {
    expect(isChainFilterHotkey({ key: 'i', target: { tagName } as unknown as EventTarget })).toBe(false);
  });

  it('ignores i inside a contenteditable', () => {
    const target = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget;
    expect(isChainFilterHotkey({ key: 'i', target })).toBe(false);
  });

  it('accepts i when focus is on an ordinary element', () => {
    const target = { tagName: 'BUTTON', isContentEditable: false } as unknown as EventTarget;
    expect(isChainFilterHotkey({ key: 'i', target })).toBe(true);
  });
});

describe('isChainFilterLockHotkey — alt-i (VAR-200)', () => {
  it('matches alt + the I key, including the dead key macOS types for Option+i', () => {
    expect(isChainFilterLockHotkey({ key: 'i', code: 'KeyI', altKey: true })).toBe(true);
    expect(isChainFilterLockHotkey({ key: 'ˆ', code: 'KeyI', altKey: true })).toBe(true);
  });

  it('needs alt, and ignores command / control chords', () => {
    expect(isChainFilterLockHotkey({ key: 'i', code: 'KeyI' })).toBe(false);
    expect(isChainFilterLockHotkey({ key: 'i', code: 'KeyI', altKey: true, metaKey: true })).toBe(false);
    expect(isChainFilterLockHotkey({ key: 'i', code: 'KeyI', altKey: true, ctrlKey: true })).toBe(false);
  });

  it('ignores other keys and typing targets', () => {
    expect(isChainFilterLockHotkey({ key: 'o', code: 'KeyO', altKey: true })).toBe(false);
    expect(isChainFilterLockHotkey({
      key: 'i', code: 'KeyI', altKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget,
    })).toBe(false);
  });

  it('leaves the plain `i` hotkey alone', () => {
    expect(isChainFilterHotkey({ key: 'i', altKey: true })).toBe(false);
  });
});
