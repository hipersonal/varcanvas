// What a column action does to the column list, and to the tokens in it.
//
// Pure, so the rules are testable without the canvas:
//   - a column is addressed by id; its view state lives on its record, so moving
//     or merging re-files nothing
//   - two tier columns trade tokens when they swap; passing over the converter
//     column changes no tier's level
//   - merging sends tokens to the neighbouring TIER, so the converter column in
//     between is skipped over and is never a merge target
//   - a new column is always a tier, and its level is how many tier columns
//     come before it

import type { ColumnRecord } from '../../../src/lib/columns';
import {
  insertColumn, moveColumn, removeColumn, sortColumns, tierRank, tiersOf,
} from '../../../src/lib/columns';
import type { ColumnAction } from './columnOps';

export interface ColumnPlan {
  /** The column list after the action. */
  columns:    ColumnRecord[];
  /**
   * The token half of the action, in the terms `planLevels` takes. Absent when
   * no tier's level changes (a move past the converter column).
   */
  tokenStep?: { action: ColumnAction; level: number };
  /** The new column, for an insert. */
  created?:   ColumnRecord;
}

/** `undefined` when the action is not possible on this column. */
export interface PlanContext {
  /** Whether any token or set is drawn in the tier column at this level. Needed to delete one. */
  holdsTokens?: (level: number) => boolean;
}

export function planColumnAction(
  cols: readonly ColumnRecord[],
  columnId: string,
  action: ColumnAction,
  newTierId: (taken: ReadonlySet<string>) => string,
  ctx: PlanContext = {},
): ColumnPlan | undefined {
  const sorted = sortColumns(cols);
  const idx    = sorted.findIndex(c => c.id === columnId);
  const column = sorted[idx];
  if (!column) { return undefined; }
  const isTier = column.kind === 'tier';
  const level  = isTier ? tierRank(cols, columnId) : -1;

  if (action === 'moveLeft' || action === 'moveRight') {
    const dir = action === 'moveLeft' ? -1 : 1;
    const neighbour = sorted[idx + dir];
    if (!neighbour) { return undefined; }
    return {
      columns: moveColumn(cols, columnId, dir),
      ...(isTier && neighbour.kind === 'tier' ? { tokenStep: { action, level } } : {}),
    };
  }

  if (action === 'delete') {
    // Only an empty tier column can simply go: a column with tokens in it has to
    // say where they go, which is what merging is. And one tier always remains.
    if (!isTier || tiersOf(cols).length <= 1 || !ctx.holdsTokens || ctx.holdsTokens(level)) { return undefined; }
    // Every column after it moves one place in, exactly as when merging into the next.
    return { columns: removeColumn(cols, columnId), tokenStep: { action: 'mergeRight', level } };
  }

  if (action === 'mergeLeft' || action === 'mergeRight') {
    // Only a tier column holds tokens to send, and only to another tier.
    if (!isTier || !tiersOf(cols)[level + (action === 'mergeLeft' ? -1 : 1)]) { return undefined; }
    return { columns: removeColumn(cols, columnId), tokenStep: { action, level } };
  }

  // insertLeft / insertRight: a new, empty tier column beside this one.
  const side = action === 'insertLeft' ? 'before' : 'after';
  const newLevel = isTier ? level + (side === 'after' ? 1 : 0) : tierRank(cols, columnId);
  const record = { id: newTierId(new Set(cols.map(c => c.id))), kind: 'tier' as const, title: `Level ${newLevel}` };
  const columns = insertColumn(cols, columnId, side, record);
  return {
    columns,
    // Every token at or past the new column's level moves one column out of its way.
    tokenStep: { action: 'insertLeft', level: newLevel },
    created: columns.find(c => c.id === record.id),
  };
}
