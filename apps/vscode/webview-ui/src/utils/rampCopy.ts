// Copy for the colour ramp flow (VAR-33): the seed's shade in the generator modal,
// and the toasts for a set generated from a seed token.

export const rampCopy = {
  seedShade:     'Seed Shade',
  seedShadeHint: 'Drag the seed in the preview, or use up/down arrow keys, to place it on another shade.',
  seedShadeHelpLabel: 'About the seed shade',
  spacingHint:   'Spreads the shades away from the seed. Drag the lightest or darkest dot on the colour square to set that end yourself; moving this slider sets both ends back.',
  spacingHelpLabel: 'About spacing',
  dragLightEnd:  'Drag to set the lightest shade',
  dragDarkEnd:   'Drag to set the darkest shade',
  previewLabel:  'Preview. Drag the seed row up or down to change its shade.',
  /** Under the seed colour while it is a token's value. */
  linkedTo:      (seed: string) => `Linked to ${seed}`,
  linkedHint:    'Change the token to change the colour.',
} as const;

export const rampToast = {
  /** ⌥-dropped on a set that has no saved parameters, so the modal opens. */
  needsSettings: (set: string, seed: string) => `${set} has no saved settings. Check the ramp made from ${seed}, then regenerate.`,
  regenerated:   (set: string, seed: string) => `${set} regenerated from ${seed}.`,
  /** A live generator's seed changed, so its set followed (VAR-33). */
  followedSeed:  (set: string, seed: string) => `${set} updated to follow ${seed}.`,
  /** A seed dropped on a set's input without ⌥. */
  holdAlt:       'Hold ⌥ while dropping to generate this set from the colour. To set one shade, drop on its own connector.',
} as const;
