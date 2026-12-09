// Copy for the controls every node card shares.

export const cardToggle = {
  collapse: (subject: string) => `Collapse ${subject}`,
  expand:   (subject: string) => `Expand ${subject}`,
} as const;

/** A token card's colour swatch, and the action it shares with the token menu. */
export const swatchCopy = {
  editColour: 'Edit Color…',
  hint:       'Double-click to edit the color',
} as const;
