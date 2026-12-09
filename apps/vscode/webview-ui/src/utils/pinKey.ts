// The `P` key pins (or unpins) the selected tokens, like the menu's "Pin to canvas".
//
// Pure, so what counts as the shortcut is testable without the canvas. A bare
// `p` only: with a modifier it belongs to the browser or the host (Cmd-P, Ctrl-P),
// and while typing it is a letter.

export const PIN_KEY = 'p';

type KeyLike = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'repeat'>;

/** Somewhere a key press is text going into a field, not a command. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) { return false; }
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || target.isContentEditable;
}

/** Is this key press the pin shortcut? Caps Lock is no different from a plain `p`. */
export function isPinKey(e: KeyLike, target: EventTarget | null): boolean {
  return e.key.toLowerCase() === PIN_KEY
    && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat
    && !isTypingTarget(target);
}
