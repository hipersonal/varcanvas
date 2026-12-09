import { describe, it, expect } from 'vitest';
import { isPinKey } from './pinKey';

const key = (over: Partial<Parameters<typeof isPinKey>[0]> = {}) =>
  ({ key: 'p', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, ...over });

describe('isPinKey', () => {
  it('is a bare p', () => {
    expect(isPinKey(key(), document.body)).toBe(true);
    expect(isPinKey(key({ key: 'P' }), document.body)).toBe(true);   // Caps Lock
  });

  it('is not p with a modifier, which belongs to the browser or the host', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'] as const) {
      expect(isPinKey(key({ [mod]: true }), document.body)).toBe(false);
    }
  });

  it('is not another key', () => {
    expect(isPinKey(key({ key: 'o' }), document.body)).toBe(false);
  });

  it('does not repeat while the key is held down', () => {
    expect(isPinKey(key({ repeat: true }), document.body)).toBe(false);
  });

  it('is a letter, not a command, while typing in a field', () => {
    expect(isPinKey(key(), document.createElement('input'))).toBe(false);
    expect(isPinKey(key(), document.createElement('textarea'))).toBe(false);
    expect(isPinKey(key(), document.createElement('select'))).toBe(false);
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isPinKey(key(), editable)).toBe(false);
  });
});
