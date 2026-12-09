// FieldEditMenu — Cut, Copy, Paste and Select all for every in-line text field.
//
// Mounted once for the whole app. A right-click on any text field opens this
// menu on the pointer, in place of the canvas's card menu and the browser's
// own (neither of which gives a field these verbs), and the same four verbs
// work from the keyboard (utils/fieldEdit.ts). Not tied to any one field: it
// follows whichever text field is under the pointer or has focus, so the card
// fields, the header search and the dialogs all get it.

import { useEffect, useState } from 'react';
import { Menu, type MenuSection } from './Menu';
import { fieldEditMenu as copy } from '../utils/fieldEditCopy';
import {
  copyFrom, cutFrom, fieldState, installFieldShortcuts, isTextField, pasteInto, selectAllIn,
  type FieldState, type TextField,
} from '../utils/fieldEdit';

interface Open { x: number; y: number; field: TextField; state: FieldState }

export function FieldEditMenu({ theme = 'light' }: { theme?: 'light' | 'dark' }) {
  const [open, setOpen] = useState<Open | null>(null);

  useEffect(() => installFieldShortcuts(), []);

  useEffect(() => {
    // Capture phase on the document, so it runs before React's own listeners and
    // before the canvas's card context menu, which would otherwise take the click.
    const onContextMenu = (e: MouseEvent) => {
      if (!isTextField(e.target)) { return; }
      e.preventDefault();
      e.stopPropagation();
      e.target.focus();
      setOpen({ x: e.clientX, y: e.clientY, field: e.target, state: fieldState(e.target) });
    };
    // An in-line field takes Escape for itself, which would leave the menu behind.
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(null); } };
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const sections: MenuSection[] = open ? [{
    items: [
      { id: 'field-cut',        ...copy.cut,       disabled: !open.state.hasSelection || open.state.readOnly, onClick: () => void cutFrom(open.field) },
      { id: 'field-copy',       ...copy.copy,      disabled: !open.state.hasSelection,                        onClick: () => void copyFrom(open.field) },
      { id: 'field-paste',      ...copy.paste,     disabled: open.state.readOnly,                             onClick: () => void pasteInto(open.field) },
      { id: 'field-select-all', ...copy.selectAll, disabled: !open.state.hasText,                             onClick: () => selectAllIn(open.field) },
    ],
  }] : [];

  return (
    <Menu
      open={open !== null}
      sections={sections}
      position={open ? { x: open.x, y: open.y } : undefined}
      onClose={() => setOpen(null)}
      theme={theme}
      minWidth={160}
      keepFocus
    />
  );
}
