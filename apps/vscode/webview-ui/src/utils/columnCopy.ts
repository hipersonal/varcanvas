// The words the column header and its menus use, in one place.

import type { ColumnRole } from '../../../src/lib/columns';
import type { SortMode } from '../types';

/** The order the sort menu lists its criteria in (VAR-81). */
export const SORT_OPTIONS: readonly SortMode[] = ['workbench', 'category', 'explicit', 'alpha'];

export const SORT_LABEL: Record<SortMode, string> = {
  workbench: 'Workbench order',
  category:  'Category',
  explicit:  'Explicit (source order)',
  alpha:     'Alphanumeric',
};

/** What each criterion does, for the sort button's tooltip. */
export const SORT_HINT: Record<SortMode, string> = {
  workbench: 'Your own arrangement, for working. Saved with the project, never written to a file.',
  category:  'Grouped by kind of token.',
  explicit:  'Files in the order they load, then each file\'s declarations in the order written. Dragging rewrites the files.',
  alpha:     'A to Z.',
};

export const columnMenu = {
  createHeader: 'Create column',
  createLeft:   'To the left of this column',
  createRight:  'To the right of this column',
  rename:       'Rename column',
  renameHint:   'Double-click to rename',
  mapAs:        'Map as…',
  roles: {
    primitive: 'Primitive tokens (Global / Base)',
    semantic:  'Semantic tokens (Alias / System)',
    component: 'Component tokens',
  } satisfies Record<ColumnRole, string>,
  /** Tooltip on the icon beside the title, for a column that has a role. */
  roleBadge: {
    primitive: 'Mapped as Primitives: receives primitive tokens',
    semantic:  'Mapped as Semantics: receives semantic tokens',
    component: 'Mapped as Components: receives component tokens',
  } satisfies Record<ColumnRole, string>,
  collapse:     'Collapse column',
  expand:       'Expand column',
  /** Hint on the strip a collapsed column becomes. */
  expandHint:   'Double-click to expand',
  moveLeft:    'Move column to the left',
  moveRight:    'Move column to the right',
  delete:       'Delete column',
  mergeLeft:    'Delete and merge to left column',
  mergeRight:   'Delete and merge to right column',
  mergeHint:    (target: string) => `Maps every token as ${target}. Token files are not changed.`,
} as const;
