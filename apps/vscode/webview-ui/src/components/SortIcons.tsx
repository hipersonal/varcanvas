// The icon for each way a column can be ordered, so the sort button shows the
// order the column is in rather than one icon for all of them (Nielsen #1,
// visibility of system status). From the Figma "Order icons" mockup (Comps),
// whose instances are named by order:
//
//   Alphanumeric  Icon/arrow-down-a-z
//   Explicit      Icon/arrow-down-code   (the file's own order: down, then code)
//   Workbench     Icon/clipboard-list    (the unnamed instance: your own working list)
//   Category      Icon/Sort              (arrow-down-wide-narrow)
//
// Everything is a lucide icon, or built like one, so it takes the same size and
// stroke as the rest of the header's buttons.

import { ArrowDownAZ, ArrowDownWideNarrow, ClipboardList, createLucideIcon, type LucideIcon } from 'lucide-react';
import type { SortMode } from '../types';

/** `Icon/arrow-down-code` — lucide has no such icon. The arrow is lucide's own; the chevrons are the Figma component's. */
export const ArrowDownCode = createLucideIcon('arrow-down-code', [
  ['path', { d: 'm3 16 4 4 4-4', key: 'arrow-head' }],
  ['path', { d: 'M7 20V4', key: 'arrow-stem' }],
  ['path', { d: 'm18 11.5 3-3.75L18 4', key: 'code-close' }],
  ['path', { d: 'm15 4-3 3.75 3 3.75', key: 'code-open' }],
]);

export const SORT_ICON: Record<SortMode, LucideIcon> = {
  workbench: ClipboardList,
  category:  ArrowDownWideNarrow,
  explicit:  ArrowDownCode,
  alpha:     ArrowDownAZ,
};
