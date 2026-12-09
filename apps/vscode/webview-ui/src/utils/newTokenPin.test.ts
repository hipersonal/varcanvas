import { describe, it, expect } from 'vitest';
import { pinToken, renamePin, togglePins, withPinned, withPinnedSets } from './newTokenPin';
import type { TokenEntry } from '../types';

const t = (name: string): TokenEntry => ({ name, rawValue: '', refs: [], file: 'a.css', level: 0 } as TokenEntry);

describe('pinToken / renamePin', () => {
  it('adds a pin without changing the set it was given', () => {
    const pins = new Set(['--a']);
    expect([...pinToken(pins, '--b')]).toEqual(['--a', '--b']);
    expect([...pins]).toEqual(['--a']);
  });

  it('keeps a pinned token pinned when it is renamed', () => {
    expect([...renamePin(new Set(['--new-token']), '--new-token', '--brand')]).toEqual(['--brand']);
  });

  it('leaves the pins alone when the renamed token was not pinned', () => {
    const pins = new Set(['--a']);
    expect(renamePin(pins, '--other', '--b')).toBe(pins);
  });
});

describe('withPinned', () => {
  const all = [t('--a'), t('--b'), t('--new-token')];

  it('puts a pinned token back when a filter took it out', () => {
    const out = withPinned([t('--a')], all, new Set(['--new-token']));
    expect(out.map(x => x.name)).toEqual(['--a', '--new-token']);
  });

  it('returns the same list when nothing is pinned, or the pinned token already shows', () => {
    const shown = [t('--a'), t('--new-token')];
    expect(withPinned(shown, all, new Set())).toBe(shown);
    expect(withPinned(shown, all, new Set(['--new-token']))).toBe(shown);
  });

  it('ignores a pin whose token does not exist', () => {
    const shown = [t('--a')];
    expect(withPinned(shown, all, new Set(['--gone']))).toBe(shown);
  });
});

describe('togglePins — the menu item', () => {
  it('pins a token, and unpins it the next time', () => {
    const on = togglePins(new Set(), ['--a']);
    expect([...on]).toEqual(['--a']);
    expect(togglePins(on, ['--a']).size).toBe(0);
  });

  it('pins the rest of a mixed selection instead of flipping each one', () => {
    expect([...togglePins(new Set(['--a']), ['--a', '--b'])].sort()).toEqual(['--a', '--b']);
  });

  it('unpins a selection only when every token in it is pinned', () => {
    expect(togglePins(new Set(['--a', '--b']), ['--a', '--b']).size).toBe(0);
  });

  it('does not change the set it was given', () => {
    const pins = new Set(['--a']);
    togglePins(pins, ['--b']);
    expect([...pins]).toEqual(['--a']);
  });
});

describe('withPinnedSets', () => {
  const set = (id: string) => ({ id, prefix: id, label: id, tokens: [], type: 'color', level: 0, file: 'a.css' }) as never;
  const all = [set('--blue'), set('--green'), set('--red')];

  it('puts a pinned set back that a filter took out, after the ones shown', () => {
    const out = withPinnedSets([all[0]], all, new Set(['--red']));
    expect(out.map((c: { id: string }) => c.id)).toEqual(['--blue', '--red']);
  });

  it('hands back what it was given when nothing pinned is missing, so memos hold', () => {
    const shown = [all[0], all[2]];
    expect(withPinnedSets(shown, all, new Set(['--red']))).toBe(shown);
    expect(withPinnedSets(shown, all, new Set())).toBe(shown);
  });

  it('ignores a pin that names no set', () => {
    const shown = [all[0]];
    expect(withPinnedSets(shown, all, new Set(['--shade-brand-500']))).toBe(shown);
  });
});
