// Copy for the buttons on a connector.

export const edgeButtons = {
  /** The green button: adds a token between the two ends. */
  bridge:   'Add a token between these two. Hold Alt to sever the connection.',
  sever:    'Sever connection',
  untrack:  'Untrack converter',
} as const;

/** Hover text of a line on a loop: a converter whose output feeds its own input. */
export const edgeLoop = 'Loop: this writes a set its own input reads. Values are copied instead of linked, and it does not update on its own.';

export const bridgeToken = {
  /** The connector's ends are not plain tokens (a variant card, say), so nothing can be put between them. */
  unsupported: 'A token can only be added between two plain tokens.',
  /** The end that would be re-pointed is one parameter of a shadow or font. */
  composite:   'A token cannot be added into a shadow or font parameter yet.',
} as const;

export const fileField = {
  placeholder: 'file',
  label:       'File to save the token in',
  /** The typed file is not one of the files in the File Manager. */
  unknown:     (file: string) => `${file} is not one of the files in the File Manager. Choose one from the list.`,
} as const;
