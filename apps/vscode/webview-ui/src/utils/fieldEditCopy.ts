// Copy for the menu that opens on a text field.

import { MOD_KEY } from './platform';

/** The shortcut as the OS writes it: `⌘X` on a Mac, `Ctrl+X` elsewhere. */
const combo = (key: string) => (MOD_KEY === 'Cmd' ? `⌘${key}` : `Ctrl+${key}`);

export const fieldEditMenu = {
  cut:       { label: 'Cut',        shortcut: combo('X') },
  copy:      { label: 'Copy',       shortcut: combo('C') },
  paste:     { label: 'Paste',      shortcut: combo('V') },
  selectAll: { label: 'Select all', shortcut: combo('A') },
} as const;
