// FileGroupNode — the group an Explicit column draws around one file's cards
// (VAR-127, VAR-128). Figma: file-group-container with file-group-header-expanded /
// -collapsed (Comps, "File Group token mockup").
//
// A column's cards are canvas nodes at coordinates, not children of a list, so the
// group cannot literally contain them: this node is the panel behind them, sized by the
// layout to the cards' bounding box, with the label row at its top. Folded, it is one
// card, and the cards it hides have their lines drawn to its connectors instead.

import { ChevronDown, ChevronRight, GitMerge } from 'lucide-react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Connector } from './Connector';
import { fileGroupCopy } from '../utils/fileGroupCopy';
import { IMPORT_HANDLE } from '../utils/importChains';
import './FileGroupNode.css';

export type FileGroupNodeData = {
  /** The file as shown (the path display mode applied), and in full for the tooltip. */
  label:     string;
  title:     string;
  /** The group of sets that span files: there is no one file to name. */
  multiple?: boolean;
  /** Tokens from this file that are in this column, and in the whole file. A set spanning files has no file total. */
  inColumn:  number;
  inFile?:   number;
  collapsed: boolean;
  /** The pointer is over the group or one of its cards. */
  hovered?:  boolean;
  /** An @import line is drawn to this group (VAR-172): its outline takes the line's colour. */
  chained?:  boolean;
  /** The file's @import chain conflicts (VAR-172). */
  conflict?: boolean;
  /** Ids of the cards folded into this group: each gets a connector here, so lines to it still end somewhere. */
  folded?:   string[];
  /** The chevron. `all` when Ctrl/Cmd was held: every group of the column folds or unfolds. */
  onToggle?: (all: boolean) => void;
  /** Cycle how the path is shown (VAR-76). */
  onCyclePath?: () => void;
};

/** Where a folded group's connectors sit: the middle of its 36px card. */
const CONNECTOR_TOP = 14;

/** Where the @import lines meet the group: level with its label row, folded or not. */
const IMPORT_PORT_TOP = 18;

/**
 * The ends of the @import lines (VAR-172), one in and one out on each side, so a
 * line can loop round the left of a column or cross to the next one. They draw
 * nothing and take no pointer: a line is not something to drag from a file.
 */
function ImportPorts() {
  const style: React.CSSProperties = {
    top: IMPORT_PORT_TOP, width: 1, height: 1, minWidth: 0, minHeight: 0,
    border: 'none', background: 'transparent', opacity: 0, pointerEvents: 'none',
  };
  return (
    <>
      <Handle type="source" id={IMPORT_HANDLE.outLeft}  position={Position.Left}  isConnectable={false} style={style} />
      <Handle type="target" id={IMPORT_HANDLE.inLeft}   position={Position.Left}  isConnectable={false} style={style} />
      <Handle type="source" id={IMPORT_HANDLE.outRight} position={Position.Right} isConnectable={false} style={style} />
      <Handle type="target" id={IMPORT_HANDLE.inRight}  position={Position.Right} isConnectable={false} style={style} />
    </>
  );
}

export function FileGroupNode({ data }: NodeProps<Node<FileGroupNodeData>>) {
  const { label, title, multiple, inColumn, inFile, collapsed, hovered, chained, conflict, folded = [], onToggle, onCyclePath } = data;
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const name = multiple ? fileGroupCopy.multipleFiles : label;

  return (
    <>
      {!multiple && <ImportPorts />}
      {collapsed && (
        <>
          <Connector type="target" id="target" top={CONNECTOR_TOP} />
          <Connector type="source" id="source" top={CONNECTOR_TOP} />
          {/* One inert connector per folded card, so the lines to and from it have an end. */}
          {folded.map(id => (
            <span key={id}>
              <Connector type="target" id={id} top={CONNECTOR_TOP} hidden />
              <Connector type="source" id={id} top={CONNECTOR_TOP} hidden />
            </span>
          ))}
        </>
      )}
      <div
        className={`file-group file-group--${collapsed ? 'collapsed' : 'expanded'}${hovered ? ' file-group--hovered' : ''}${chained ? ' file-group--chained' : ''}`}
        data-testid="file-group"
      >
        <div className="file-group__row">
          <button
            type="button"
            className="file-group__chevron nodrag nopan"
            aria-expanded={!collapsed}
            aria-label={collapsed ? fileGroupCopy.expand(name) : fileGroupCopy.collapse(name)}
            title={fileGroupCopy.chevronHint(collapsed)}
            onClick={e => onToggle?.(e.ctrlKey || e.metaKey)}
          >
            <Chevron size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`file-group__path nodrag nopan${multiple ? ' file-group__path--multiple' : ''}`}
            title={multiple ? fileGroupCopy.multipleFilesHint : title}
            onClick={() => onCyclePath?.()}
          >
            {name}
          </button>
          {!multiple && inFile !== undefined && (
            <span className="file-group__counter" aria-label={fileGroupCopy.counterLabel(inColumn, inFile)} title={fileGroupCopy.counterLabel(inColumn, inFile)}>
              (<strong>{inColumn}</strong>/{inFile})
            </span>
          )}
          {multiple && (
            <span className="file-group__counter" aria-label={fileGroupCopy.tokensLabel(inColumn)}>(<strong>{inColumn}</strong>)</span>
          )}
          {conflict && (
            <span className="file-group__conflict" role="img" aria-label={fileGroupCopy.conflict} title={fileGroupCopy.conflict}>
              <GitMerge size={12} strokeWidth={1.5} aria-hidden="true" />
            </span>
          )}
        </div>
        {collapsed && <span className="file-group__stack" aria-hidden="true" />}
      </div>
    </>
  );
}
