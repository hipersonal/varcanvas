import { describe, it, expect } from 'vitest';
import { isSpacePanKey } from './spacePan';

const key = (init: Partial<Parameters<typeof isSpacePanKey>[0]> = {}) =>
  ({ code: 'Space', metaKey: false, ctrlKey: false, altKey: false, target: document.body, ...init });

describe('isSpacePanKey', () => {
  it('is Space on the canvas', () => {
    expect(isSpacePanKey(key())).toBe(true);
  });

  it('is not another key', () => {
    expect(isSpacePanKey(key({ code: 'KeyA' }))).toBe(false);
  });

  it('is not Space with a modifier', () => {
    expect(isSpacePanKey(key({ metaKey: true }))).toBe(false);
    expect(isSpacePanKey(key({ ctrlKey: true }))).toBe(false);
    expect(isSpacePanKey(key({ altKey: true }))).toBe(false);
  });

  it('is not Space typed into a field', () => {
    expect(isSpacePanKey(key({ target: document.createElement('input') }))).toBe(false);
    expect(isSpacePanKey(key({ target: document.createElement('textarea') }))).toBe(false);
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isSpacePanKey(key({ target: editable }))).toBe(false);
  });

  it('is Space on a button, which would otherwise be pressed', () => {
    expect(isSpacePanKey(key({ target: document.createElement('button') }))).toBe(true);
  });
});
