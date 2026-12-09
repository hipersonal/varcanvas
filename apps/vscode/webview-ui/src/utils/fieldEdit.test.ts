import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  copyFrom, cutFrom, fieldState, installFieldShortcuts, isTextField, pasteInto, selectAllIn,
} from './fieldEdit';

let clipboard = '';
beforeEach(() => {
  clipboard = '';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async (t: string) => { clipboard = t; }), readText: vi.fn(async () => clipboard) },
  });
  // jsdom has no editing commands, which is exactly the case the fallbacks are for.
  (document as unknown as { execCommand?: unknown }).execCommand = undefined;
});
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers(); });

function field(value: string, start = 0, end = value.length, tag: 'input' | 'textarea' = 'input') {
  const el = document.createElement(tag);
  el.value = value;
  document.body.appendChild(el);
  el.focus();
  el.setSelectionRange(start, end);
  return el;
}

describe('isTextField', () => {
  it('takes text inputs and textareas, and nothing else', () => {
    expect(isTextField(document.createElement('input'))).toBe(true);
    expect(isTextField(document.createElement('textarea'))).toBe(true);
    const box = document.createElement('input'); box.type = 'checkbox';
    expect(isTextField(box)).toBe(false);
    const off = document.createElement('input'); off.disabled = true;
    expect(isTextField(off)).toBe(false);
    expect(isTextField(document.createElement('div'))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe('fieldState', () => {
  it('says whether anything is selected, whether there is text, and whether it can be changed', () => {
    const f = field('brand-primary', 0, 5);
    expect(fieldState(f)).toEqual({ hasSelection: true, hasText: true, readOnly: false });
    f.setSelectionRange(3, 3); f.readOnly = true;
    expect(fieldState(f)).toEqual({ hasSelection: false, hasText: true, readOnly: true });
  });
});

describe('the four verbs', () => {
  it('copies the selection and leaves the field alone', async () => {
    const f = field('brand-primary', 0, 5);
    await copyFrom(f);
    expect(clipboard).toBe('brand');
    expect(f.value).toBe('brand-primary');
  });

  it('copies nothing when nothing is selected', async () => {
    await copyFrom(field('brand', 2, 2));
    expect(clipboard).toBe('');
  });

  it('cuts the selection out, and the field hears about it', async () => {
    const f = field('brand-primary', 5, 13);
    const heard = vi.fn(); f.addEventListener('input', heard);
    await cutFrom(f);
    expect(clipboard).toBe('-primary');
    expect(f.value).toBe('brand');
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('only copies from a read-only field', async () => {
    const f = field('locked', 0, 6); f.readOnly = true;
    await cutFrom(f);
    expect(clipboard).toBe('locked');
    expect(f.value).toBe('locked');
  });

  it('pastes over the selection and leaves the caret after it', async () => {
    clipboard = 'sepia';
    const f = field('theme-ocean', 6, 11);
    const heard = vi.fn(); f.addEventListener('input', heard);
    await pasteInto(f);
    expect(f.value).toBe('theme-sepia');
    expect(f.selectionStart).toBe(11);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('pastes a multi-line clipboard into a one-line field on one line', async () => {
    clipboard = 'a\nb';
    const f = field('');
    await pasteInto(f);
    expect(f.value).toBe('a b');
  });

  it('keeps a multi-line paste in a textarea', async () => {
    clipboard = 'a\nb';
    const f = field('', 0, 0, 'textarea');
    await pasteInto(f);
    expect(f.value).toBe('a\nb');
  });

  it('does not paste into a read-only field', async () => {
    clipboard = 'x';
    const f = field('locked'); f.readOnly = true;
    await pasteInto(f);
    expect(f.value).toBe('locked');
  });

  it('selects everything', () => {
    const f = field('brand-primary', 2, 2);
    selectAllIn(f);
    expect([f.selectionStart, f.selectionEnd]).toEqual([0, 13]);
  });
});

describe('the keyboard', () => {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
  const press = (target: HTMLElement, key: string) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, metaKey: mac, ctrlKey: !mac });
    target.dispatchEvent(e);
    return e;
  };

  it('selects all on the key, in any text field, and the page does not get it', () => {
    const off = installFieldShortcuts();
    const f = field('brand-primary', 2, 2);
    const e = press(f, 'a');
    expect(e.defaultPrevented).toBe(true);
    expect([f.selectionStart, f.selectionEnd]).toEqual([0, 13]);
    off();
  });

  it('leaves a key press alone outside a text field', () => {
    const off = installFieldShortcuts();
    const div = document.createElement('div'); document.body.appendChild(div);
    expect(press(div, 'a').defaultPrevented).toBe(false);
    off();
  });

  it('steps in for paste when the browser produced no paste event', async () => {
    vi.useFakeTimers();
    clipboard = 'sepia';
    const off = installFieldShortcuts();
    const f = field('theme-', 6, 6);
    press(f, 'v');
    await vi.runAllTimersAsync();
    expect(f.value).toBe('theme-sepia');
    off();
  });

  it('does nothing more when the browser did paste, so the text is never pasted twice', async () => {
    vi.useFakeTimers();
    clipboard = 'sepia';
    const off = installFieldShortcuts();
    const f = field('theme-', 6, 6);
    press(f, 'v');
    f.dispatchEvent(new Event('paste', { bubbles: true }));   // the browser's own, as the key's default action
    await vi.runAllTimersAsync();
    expect(f.value).toBe('theme-');
    off();
  });

  it('steps in for copy and cut the same way', async () => {
    vi.useFakeTimers();
    const off = installFieldShortcuts();
    const f = field('brand-primary', 0, 5);
    press(f, 'c');
    await vi.runAllTimersAsync();
    expect(clipboard).toBe('brand');
    press(f, 'x');
    await vi.runAllTimersAsync();
    expect(f.value).toBe('-primary');
    off();
  });
});
