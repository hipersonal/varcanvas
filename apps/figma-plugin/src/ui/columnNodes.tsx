// What a column is made of besides its cards, as nodes of the canvas (VAR-218): the header that
// names the collection, the buttons that add a token to it, and the dashed column that adds a
// collection. The VS Code app draws these as overlays so its headers can stay put while the
// cards scroll; here they are nodes, so they pan and zoom with the cards and need no layer of
// their own. They are built from the same shared pieces (ColumnHeader, Button), as in the
// "Plugin Mockup" frames of the Figma file.

import { Plus } from 'lucide-react';
import type { Node, NodeProps } from '@xyflow/react';
import { Button } from '@varcanvas/ui/components/Button';
import { ColumnHeader } from '@varcanvas/ui/components/ColumnHeader';
import type { SortMode } from '@varcanvas/ui/types';

export type ColumnHeaderData = {
  label: string;
  sortMode: SortMode;
  onSortModeChange: (mode: SortMode) => void;
  theme: 'light' | 'dark';
  width: number;
  /** Folded to its strip: its cards are not drawn. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
};

export type AddData = {
  label: string;
  /** What a screen reader and the tooltip say: where the thing will go. */
  title: string;
  width: number;
  /** Given the click, so a menu can open where it was. */
  onClick: (e: React.MouseEvent) => void;
  /** The dashed column, which fills the height it is given. */
  height?: number;
};

/** The dashed outline the mockups give every "create" button. */
const DASHED: React.CSSProperties = { borderStyle: 'dashed' };

/** The header of one column: the collection, named as where its variables go (`/Name`), and how its cards are sorted. */
export function ColumnHeaderNode({ data }: NodeProps<Node<ColumnHeaderData>>) {
  return (
    <div className="nodrag nopan">
      <ColumnHeader
        label={data.label}
        sortMode={data.sortMode}
        onSortModeChange={data.onSortModeChange}
        theme={data.theme}
        width={data.width}
        labelAs="target"
        collapsed={data.collapsed}
        onToggleCollapse={data.onToggleCollapse}
      />
    </div>
  );
}

/** "+ Create Token", above or below the cards of a column. */
export function NewTokenNode({ data }: NodeProps<Node<AddData>>) {
  return (
    <div className="nodrag nopan" style={{ width: data.width }}>
      <Button
        variant="secondary" title={data.title} ariaLabel={data.title} onClick={data.onClick}
        leadingIcon={<Plus />}
        style={{ ...DASHED, width: '100%', height: 'var(--font-body2-line-height)' }}
      >
        {data.label}
      </Button>
    </div>
  );
}

/** The dashed column after the last one: "+ Create Collection". */
export function NewCollectionNode({ data }: NodeProps<Node<AddData>>) {
  return (
    <div className="nodrag nopan" style={{ width: data.width, height: data.height }}>
      <Button
        variant="secondary" title={data.title} ariaLabel={data.title} onClick={data.onClick}
        leadingIcon={<Plus />}
        style={{ ...DASHED, width: '100%', height: '100%', background: 'transparent' }}
      >
        {data.label}
      </Button>
    </div>
  );
}
