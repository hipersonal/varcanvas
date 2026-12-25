// The words the Preferences panel uses, in one place. The variants preference keeps its own (modeSetCopy).

export const preferencesCopy = {
  title: 'Preferences',
  snap: {
    label: 'Horizontal drag snap distance',
    ariaLabel: 'Horizontal drag snap distance in pixels',
    unit: 'px',
    hint: 'How far a card must travel sideways before the drag moves it to another tier. Shorter makes promoting quicker; longer keeps vertical reordering from re-tiering a token by accident.',
  },
  /** In Preferences and at the foot of the setup dialog. */
  stealth: {
    label: 'Stealth mode',
    hint: 'var(anvas writes no comments in your files, and adds its own file, varcanvas.meta.json, to .gitignore. Comments already in your files stay.',
  },
  maxZoom: {
    label: 'Maximum zoom',
    ariaLabel: 'Maximum zoom in percent',
    unit: '%',
    hint: 'How far in the canvas zooms. 100% is the default: a card is never drawn larger than it is. Raise it to read small values up close.',
  },
} as const;
