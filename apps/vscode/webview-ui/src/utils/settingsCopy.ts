// The words the Settings panel uses, in one place. The variants setting keeps its own (modeSetCopy).

export const settingsCopy = {
  title: 'Settings',
  snap: {
    label: 'Horizontal drag snap distance',
    ariaLabel: 'Horizontal drag snap distance in pixels',
    unit: 'px',
    hint: 'How far a card must travel sideways before the drag moves it to another tier. Shorter makes promoting quicker; longer keeps vertical reordering from re-tiering a token by accident.',
  },
  maxZoom: {
    label: 'Maximum zoom',
    ariaLabel: 'Maximum zoom in percent',
    unit: '%',
    hint: 'How far in the canvas zooms. 100% is the default: a card is never drawn larger than it is. Raise it to read small values up close.',
  },
} as const;
