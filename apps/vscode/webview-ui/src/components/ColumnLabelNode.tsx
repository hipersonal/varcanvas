import type { Node, NodeProps } from '@xyflow/react';
import { ColumnHeader } from './ColumnHeader';
import type { SortMode } from '../types';
import type { ColumnAction } from '../utils/columnOps';
import type { ColumnRole } from '../../../src/lib/columns';

export type ColumnLabelData = {
  label:             string;
  /** Tier level of a tier column; for the converter column, how many tiers lie before it. */
  level:             number;
  /** The column's id (VAR-194) — what its actions act on, and what keys it in the overlay. */
  columnId?:         string;
  sortMode?:         SortMode;
  theme?:            'light' | 'dark';
  onSortModeChange?: (mode: SortMode) => void;
  /** TOK-55: double-clicking the header selects all tokens in this column. */
  onDoubleClick?:    () => void;
  /** VAR-81: see ColumnHeader's own props — preparatory, not wired to file writes yet. */
  targetPath?:         string;
  targetPathOptions?:  string[];
  onTargetPathChange?: (path: string) => void;
  /** Titles of the columns either side — whatever they are — for the "Move" items. */
  neighbours?:     { left?: string; right?: string };
  /** Titles of the tier columns either side, for the "Merge" items. Defaults to `neighbours`. */
  mergeNeighbours?: { left?: string; right?: string };
  onColumnAction?: (action: ColumnAction) => void;
  /** VAR-167: what the column is mapped as, changing it, renaming it, and asking for a name on creation. */
  role?:           ColumnRole;
  onMapAs?:        (role: ColumnRole) => void;
  onRename?:       (title: string) => void;
  autoRename?:     boolean;
  onRenameEnd?:    () => void;
  /** Nothing is drawn in this column; whether it may be deleted. */
  isEmpty?:        boolean;
  canDelete?:      boolean;
  /** The column's card width, so the header spans the column it heads. */
  width?:          number;
  /** `converters` heads a column of converter nodes rather than a tier (VAR-166). */
  variant?:        'tier' | 'converters';
  /** Canvas x of the column, when it is not one of the tier columns (`colX` knows only those). */
  x?:              number;
  /** Folded to its strip, and how to fold or unfold it (the converter column does not fold). */
  collapsed?:        boolean;
  onToggleCollapse?: () => void;
};

/**
 * The header itself, free of React Flow. The canvas draws it in an overlay
 * rather than as a node so it can stay at the top while the cards scroll.
 */
export function ColumnLabelContent({ data }: { data: ColumnLabelData }) {
  return (
    // Outer div keeps RF pointer-events neutral; inner re-enables them for interactivity
    <div style={{ pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'all' }} onDoubleClick={data.onDoubleClick}>
        <ColumnHeader
          label={data.label}
          sortMode={data.sortMode ?? 'explicit'}
          onSortModeChange={data.onSortModeChange ?? (() => {})}
          theme={data.theme ?? 'light'}
          targetPath={data.targetPath}
          targetPathOptions={data.targetPathOptions}
          onTargetPathChange={data.onTargetPathChange}
          neighbours={data.neighbours}
          mergeNeighbours={data.mergeNeighbours}
          onColumnAction={data.onColumnAction}
          role={data.role}
          onMapAs={data.onMapAs}
          onRename={data.onRename}
          autoRename={data.autoRename}
          onRenameEnd={data.onRenameEnd}
          isEmpty={data.isEmpty}
          canDelete={data.canDelete}
          width={data.width}
          variant={data.variant}
          collapsed={data.collapsed}
          onToggleCollapse={data.onToggleCollapse}
        />
      </div>
    </div>
  );
}

export function ColumnLabelNode({ data }: NodeProps<Node<ColumnLabelData>>) {
  return <ColumnLabelContent data={data} />;
}
