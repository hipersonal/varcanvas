import { describe, expect, it } from 'vitest';
import {
  clampWindowSize, COMMANDS, initialWindowSize, isMainMessage, isUiMessage, PROTOCOL_VERSION, restorePreferences, restoreWindowSize, WINDOW_DEFAULT, WINDOW_LIMITS,
} from '../src/shared/protocol';

describe('isUiMessage', () => {
  it('accepts each message the UI sends', () => {
    expect(isUiMessage({ type: 'ready', protocol: PROTOCOL_VERSION })).toBe(true);
    expect(isUiMessage({ type: 'resize', width: 800, height: 600 })).toBe(true);
    expect(isUiMessage({ type: 'close' })).toBe(true);
    expect(isUiMessage({ type: 'savePreferences', preferences: { maxZoom: 200 } })).toBe(true);
  });

  it('rejects preferences that are not a usable number', () => {
    for (const preferences of [undefined, null, {}, { maxZoom: '200' }, { maxZoom: NaN }, { maxZoom: 0 }]) {
      expect(isUiMessage({ type: 'savePreferences', preferences })).toBe(false);
    }
  });

  it('accepts each kind of edit, and rejects one that is not shaped like any', () => {
    const edits = [
      { kind: 'value', name: '--a', value: '#fff' }, { kind: 'value', name: '--a', theme: 'dark', value: '1' },
      { kind: 'unlink', name: '--a' }, { kind: 'unlink', name: '--a', theme: 'dark' },
      { kind: 'rename', name: '--a', newName: '--b' },
      { kind: 'create', name: 'a', value: '#fff' }, { kind: 'create', name: 'a', value: '#fff', collection: 'Global' },
      { kind: 'createCollection', name: 'Brand' },
      { kind: 'duplicate', name: '--a' },
      { kind: 'remap', name: '--a', to: 'COLOR' }, { kind: 'remap', name: '--a', to: 'FLOAT' }, { kind: 'remap', name: '--a', to: 'STRING' },
      { kind: 'delete', names: ['--a', '--b'] },
    ];
    for (const edit of edits) { expect(isUiMessage({ type: 'edit', edit })).toBe(true); }
    for (const edit of [undefined, null, {}, { kind: 'burn' }, { kind: 'value', name: '--a' }, { kind: 'value', name: 1, value: 'x' },
      { kind: 'value', name: '--a', theme: 3, value: 'x' }, { kind: 'rename', name: '--a' }, { kind: 'delete', names: [] },
      { kind: 'delete', names: [1] }, { kind: 'delete' }, { kind: 'create', name: 'a', value: 'x', collection: 3 }, { kind: 'createCollection' }, { kind: 'createCollection', name: 1 },
      { kind: 'remap', name: '--a' }, { kind: 'remap', name: '--a', to: 'BOOLEAN' }, { kind: 'remap', name: '--a', to: 'color' }, { kind: 'remap', to: 'COLOR' }]) {
      expect(isUiMessage({ type: 'edit', edit })).toBe(false);
    }
    expect(isUiMessage({ type: 'edit' })).toBe(false);
  });

  it('rejects anything malformed, since onmessage hands over whatever arrives', () => {
    for (const bad of [null, undefined, 'ready', 3, [], {}, { type: 'nope' },
      { type: 'ready' }, { type: 'resize', width: 800 }, { type: 'resize', width: -1, height: 5 },
      { type: 'resize', width: NaN, height: 5 }, { type: 'resize', width: '800', height: 600 }]) {
      expect(isUiMessage(bad)).toBe(false);
    }
  });
});

describe('isMainMessage', () => {
  const init = { type: 'init', protocol: 1, pluginVersion: '0.0.1', fileName: 'DS', editorType: 'figma' };

  it('accepts the handshake reply', () => { expect(isMainMessage(init)).toBe(true); });

  it('accepts the graph, and the failure to read it', () => {
    const graph = { tokens: [], collections: [], files: [], tiers: {}, tflowCollections: [] };
    expect(isMainMessage({ type: 'graph', graph })).toBe(true);
    expect(isMainMessage({ type: 'readFailed', message: 'No.' })).toBe(true);
    expect(isMainMessage({ type: 'editFailed', message: 'No.' })).toBe(true);
    expect(isMainMessage({ type: 'editFailed' })).toBe(false);
  });

  it('rejects a graph that is not one, and a failure with no words', () => {
    expect(isMainMessage({ type: 'graph' })).toBe(false);
    expect(isMainMessage({ type: 'graph', graph: { tokens: [] } })).toBe(false);
    expect(isMainMessage({ type: 'graph', graph: 'tokens' })).toBe(false);
    expect(isMainMessage({ type: 'readFailed' })).toBe(false);
  });

  it('rejects one with a field missing or mistyped', () => {
    expect(isMainMessage({ ...init, fileName: undefined })).toBe(false);
    expect(isMainMessage({ ...init, protocol: '1' })).toBe(false);
    expect(isMainMessage({ type: 'other' })).toBe(false);
    expect(isMainMessage(null)).toBe(false);
  });
});

describe('the window size', () => {
  it('is kept inside the limits, and rounded', () => {
    expect(clampWindowSize(1000.4, 700.6)).toEqual({ width: 1000, height: 701 });
    expect(clampWindowSize(1, 1)).toEqual({ width: WINDOW_LIMITS.minWidth, height: WINDOW_LIMITS.minHeight });
    expect(clampWindowSize(1e6, 1e6)).toEqual({ width: WINDOW_LIMITS.maxWidth, height: WINDOW_LIMITS.maxHeight });
  });

  it('is restored from what was stored when that is usable, and clamped', () => {
    expect(restoreWindowSize({ width: 1200, height: 800 })).toEqual({ width: 1200, height: 800 });
    expect(restoreWindowSize({ width: 10, height: 10 })).toEqual({ width: WINDOW_LIMITS.minWidth, height: WINDOW_LIMITS.minHeight });
  });

  it('falls back to the default for anything else, without sharing the default object', () => {
    for (const bad of [undefined, null, 'x', {}, { width: 'a', height: 1 }, { width: NaN, height: 5 }, { width: 5 }]) {
      expect(restoreWindowSize(bad)).toEqual(WINDOW_DEFAULT);
    }
    expect(restoreWindowSize(undefined)).not.toBe(WINDOW_DEFAULT);
  });
});

describe('initialWindowSize', () => {
  const saved = { width: 1200, height: 800 };
  it('opens at the remembered size', () => {
    expect(initialWindowSize(COMMANDS.open, saved)).toEqual(saved);
    expect(initialWindowSize(undefined, saved)).toEqual(saved);
  });
  it('opens at the default after "Reset window size"', () => {
    expect(initialWindowSize(COMMANDS.resetSize, saved)).toEqual(WINDOW_DEFAULT);
  });
});

describe('restorePreferences', () => {
  it('keeps a usable maximum zoom', () => { expect(restorePreferences({ maxZoom: 300 })).toEqual({ maxZoom: 300 }); });
  it('drops what is not usable, and what it does not know', () => {
    for (const saved of [undefined, null, 'x', {}, { maxZoom: '300' }, { maxZoom: Infinity }, { maxZoom: -5 }]) {
      expect(restorePreferences(saved)).toEqual({});
    }
    expect(restorePreferences({ maxZoom: 150, other: 1 })).toEqual({ maxZoom: 150 });
  });
});
