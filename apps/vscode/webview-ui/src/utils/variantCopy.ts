// The words the Variants menu and the variant chips use, in one place.
//
// The axes are named for what the person is choosing, not for how they are told
// apart in the files: a *mode* is light or dark; a *theme* is a look such as
// vibrant or muted; *media* is a breakpoint.

import type { VariantAxis } from '../../../src/lib/variants';

export const variantAxisLabel: Record<VariantAxis, string> = {
  scheme: 'Mode',
  brand:  'Themes',
  media:  'Media',
};

/** What each axis holds, for the menu's tooltip. */
export const variantAxisHint: Record<VariantAxis, string> = {
  scheme: 'Light and dark. With none picked, both show at once.',
  brand:  'Looks such as vibrant or muted. With none picked, every one shows at once.',
  media:  'Breakpoints. With none picked, every one shows at once.',
};

export const variantChip = {
  /** The declaration made outside any theme or breakpoint, when the project names no default mode. */
  base: 'Default',
  /** Tooltip of a chip on a card: what the card is showing. */
  title: (label: string) => `Shown in ${label}`,
  /** A card the filter keeps for its base value: it declares nothing in the variant, but reads a token that does. */
  inherited: 'Inherited',
  inheritedTitle: 'Not declared in this variant. Its base value applies here, and reads a token this variant changes.',
} as const;
