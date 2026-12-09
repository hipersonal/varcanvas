// Copy for pinning a token, or a set, to the canvas.

export const pinMenu = {
  pin:   'Pin to canvas',
  unpin: 'Unpin from canvas',
  hint:  'Keeps the card on the canvas whatever the filters say.',
  /** The key that does the same (see utils/pinKey.ts), shown beside the menu item. */
  shortcut: 'P',
} as const;

/** The toolbar button that takes every pin off at once. */
export const clearPinsCopy = {
  label:    'Clear all pins',
  /** Shown while nothing is pinned. */
  nonePinned: 'Clear all pins (nothing is pinned)',
} as const;

export const pinToast = {
  pinned:   (n: number) => (n === 1 ? 'Pinned. It stays on the canvas whatever the filters say.' : `Pinned ${n} cards. They stay on the canvas whatever the filters say.`),
  unpinned: (n: number) => (n === 1 ? 'Unpinned. It follows the filters again.' : `Unpinned ${n} cards. They follow the filters again.`),
  cleared:  (n: number) => (n === 1 ? 'Cleared 1 pin. Undo brings it back.' : `Cleared ${n} pins. Undo brings them back.`),
} as const;
