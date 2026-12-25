// Copy for mode sets: a token's variants (light/dark, themes, breakpoints) drawn as
// the members of one card.

export const modeSetCopy = {
  /** Under the name, where a set says how many tokens it has. */
  count: (n: number) => `${n} variants`,
  /** The choice, in Preferences. */
  preference:  'Group variants into one card',
  preferenceHint: 'Shows a token that has more than one value (light and dark, a theme, a breakpoint) as one card with a row per value. A Variants filter greys out the rows it leaves out instead of hiding them. Turn it off to give each value a card of its own.',
  /** On a member the Variants filter leaves out. */
  disabled: (variant: string) => `${variant} is filtered out. Clear the Variants filter to edit it.`,
  /** The header's samples. */
  samples: (variants: string[]) => `Values in ${variants.join(', ')}`,
} as const;
