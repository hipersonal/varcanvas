// Copy for colour modifiers: the menu entry, the "New Colour Modifier" modal and the card's rows.

import type { ModifierRole } from '../../../src/lib/colorModifier';

export type ModifierChange = 'alpha' | 'rgb';

export const colorModifierCopy = {
  menuLabel:       'Colour modifier',
  menuDescription: 'A colour made from another one with its opacity or red, green and blue changed. It follows the source as it changes.',
  title:           'New Colour Modifier',
  sourceLabel:     'Colour',
  sourcePlaceholder: 'var(--brand)',
  sourceUnknown:   'Not a colour, or a token that resolves to one.',
  changeLabel:     'Change',
  change:          { alpha: 'Opacity', rgb: 'RGB' } satisfies Record<ModifierChange, string>,
  about: {
    alpha: 'Keeps the colour and sets how opaque it is.',
    rgb:   'Moves the red, green and blue channels up or down.',
  } satisfies Record<ModifierChange, string>,
  opacityLabel:    'Opacity',
  /** Field labels of the channel offsets. */
  channelLabel:    { r: 'Red', g: 'Green', b: 'Blue' } as Record<'r' | 'g' | 'b', string>,
  channelField:    (channel: string) => `${channel} offset`,
  previewLabel:    'Preview',
  before:          'Colour',
  after:           'Result',
  nameLabel:       'Name',
  namePlaceholder: 'brand-subtle',
  nameTaken:       (name: string) => `${name} already exists.`,
  valueLabel:      'Value',
  create:          'Create',
  cancel:          'Cancel',
  /** Row labels on the card, matching the modal. */
  rows: { from: 'colour', r: 'red', g: 'green', b: 'blue', alpha: 'alpha' } satisfies Record<ModifierRole, string>,
  /** Swatch on the card: the colour in, and what it becomes. */
  swatch:          (before: string, after: string) => `${before} becomes ${after}`,
  cardIcon:        'Colour modifier',
} as const;
