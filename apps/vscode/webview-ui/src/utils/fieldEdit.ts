// Cut, copy, paste and select all in a text field.
//
// The canvas does not leave these to the host. A right-click on a field is the
// canvas's own (a card's context menu), the field's native menu never opens, and
// a webview host may not hand a field the clipboard keys at all. So every in-line
// field gets the four verbs from here: through a small menu, and through the
// keyboard, where the browser's own handling is left to act first and this only
// steps in when it did not.
//
// DOM only, no React: it works on whichever input or textarea has focus, wherever
// in the page it is, so the card fields, the header search and the dialogs all
// share it.

export type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Input types that take typed text. A checkbox, a slider or a colour well is not a text field. */
const TEXT_TYPES = new Set(['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number']);

export function isTextField(target: EventTarget | null): target is TextField {
  if (target instanceof HTMLTextAreaElement) { return !target.disabled; }
  return target instanceof HTMLInputElement && !target.disabled && TEXT_TYPES.has(target.type);
}

export interface FieldState {
  hasSelection: boolean;
  hasText:      boolean;
  readOnly:     boolean;
}

export function fieldState(field: TextField): FieldState {
  return {
    hasSelection: (field.selectionStart ?? 0) !== (field.selectionEnd ?? 0),
    hasText:      field.value.length > 0,
    readOnly:     field.readOnly,
  };
}

const selectedText = (field: TextField): string =>
  field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);

function run(command: string, value?: string): boolean {
  try { return typeof document.execCommand === 'function' && document.execCommand(command, false, value); }
  catch { return false; }
}

/** Replace the selection with `text`, as typing would: one undo step, and the field's own change handler runs. */
function insert(field: TextField, text: string): void {
  field.focus();
  if (run(text ? 'insertText' : 'delete', text)) { return; }
  // No editing commands (or the host refused them): write the value ourselves. The
  // field's change handler hears it from the `input` event, as it does from typing.
  const start = field.selectionStart ?? field.value.length;
  const end   = field.selectionEnd   ?? start;
  field.setRangeText(text, start, end, 'end');
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

export function selectAllIn(field: TextField): void {
  field.focus();
  field.select();
}

export async function copyFrom(field: TextField): Promise<void> {
  const text = selectedText(field);
  if (!text) { return; }
  field.focus();
  if (run('copy')) { return; }
  try { await navigator.clipboard.writeText(text); } catch { /* no clipboard to write to */ }
}

export async function cutFrom(field: TextField): Promise<void> {
  if (field.readOnly) { return copyFrom(field); }
  const text = selectedText(field);
  if (!text) { return; }
  field.focus();
  if (run('cut')) { return; }
  try { await navigator.clipboard.writeText(text); } catch { return; }
  insert(field, '');
}

export async function pasteInto(field: TextField): Promise<void> {
  if (field.readOnly) { return; }
  field.focus();
  let text: string;
  try { text = await navigator.clipboard.readText(); }
  catch { run('paste'); return; }   // the host may allow what the page API will not
  if (text) { insert(field, field.tagName === 'INPUT' ? text.replace(/\r?\n/g, ' ') : text); }
}

// ── The keyboard ─────────────────────────────────────────────────────────────

const VERBS = { x: 'cut', c: 'copy', v: 'paste' } as const;

/** Ctrl on Windows and Linux, Cmd on a Mac. */
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
const hasMod = (e: KeyboardEvent) => (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey;

/**
 * Cut, copy, paste and select all from the keyboard, in any text field.
 *
 * Select all is done here outright. For the other three the browser's own
 * handling runs first and is left alone: if its `cut`, `copy` or `paste` event
 * arrives, nothing more is done, so the text is never cut or pasted twice. Only
 * when the key press produced no such event (a host that swallows the shortcut)
 * is the verb carried out here instead.
 */
export function installFieldShortcuts(doc: Document = document): () => void {
  let pending: { verb: 'cut' | 'copy' | 'paste'; field: TextField } | null = null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (!hasMod(e) || e.repeat || !isTextField(e.target)) { return; }
    const key = e.key.toLowerCase();
    if (key === 'a') { e.preventDefault(); selectAllIn(e.target); return; }
    if (!(key in VERBS)) { return; }
    const verb  = VERBS[key as keyof typeof VERBS];
    const field = e.target;
    const mine  = { verb, field };
    pending = mine;
    // The browser's event fires as part of this key press's default action, before
    // the next task. If it has not by then, it is not coming.
    setTimeout(() => {
      if (pending !== mine) { return; }
      pending = null;
      if (verb === 'copy')  { void copyFrom(field); }
      if (verb === 'cut')   { void cutFrom(field); }
      if (verb === 'paste') { void pasteInto(field); }
    }, 0);
  };
  const onClipboardEvent = () => { pending = null; };

  doc.addEventListener('keydown', onKeyDown, true);
  for (const verb of ['cut', 'copy', 'paste']) { doc.addEventListener(verb, onClipboardEvent, true); }
  return () => {
    doc.removeEventListener('keydown', onKeyDown, true);
    for (const verb of ['cut', 'copy', 'paste']) { doc.removeEventListener(verb, onClipboardEvent, true); }
  };
}
