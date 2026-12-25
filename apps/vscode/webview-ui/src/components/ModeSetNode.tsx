// ModeSetNode — a token's variants as one card with a member each: its light and
// dark values, its brand themes, its breakpoint overrides (@media). Drawn like a
// set (CollectionNode) and built from the same parts: the card shell, the member
// rows (SetMemberRow), the fold control and the connectors.
//
// It is still one token: the card's id is the token's name, so selecting, pinning,
// dragging and the context menu work as on a token card. Grouping is a view choice
// (Preferences, "Group variants into one card"); turned off, the same token is drawn
// as a card per variant again (see utils/modeSets.ts).
//
// Header signifier: a colour shows two overlapping samples, the variant the canvas
// shows in front; anything else shows the glyph its token card has. A variant the
// Variants filter leaves out stays in the card as a disabled member.

import { MoveVertical, Pin, Quote } from 'lucide-react';
import type { Node, NodeProps } from '@xyflow/react';
import type { ModeSetMember, TokenEntry } from '../types';
import { BaseNode } from './base-node';
import { Connector } from './Connector';
import { CardToggle } from './CardToggle';
import { EditableField } from './VarCanvasNode';
import { SetMemberRow } from './SetMemberRow';
import { TokenSampleText } from './TokenSampleText';
import { modeSetCopy } from '../utils/modeSetCopy';
import { variantChip } from '../utils/variantCopy';
import { COLL_CARD_BORDER_W, COLL_EXPANDED_ROW, COLL_HEADER_H, COLL_ROW_LIST_BORDER_W } from '../utils/columnLayout';
import './ModeSetNode.css';

// The token's own fields, re-mapped so React Flow sees a plain record (an interface is not one).
export type ModeSetNodeData = { [K in keyof TokenEntry]: TokenEntry[K] } & {
  /** One resolved colour per member, in member order. */
  memberColors: (string | undefined)[];
  expanded:     boolean;
  onToggle:     (id: string) => void;
  /** Renames the token (every variant at once). */
  onRename?:    (newName: string) => void;
  /** Rewrites one variant's value. */
  onMemberValue?: (member: ModeSetMember, value: string) => void;
  cardWidth?:   number;
  isPinned?:    boolean;
  editingLocked?: boolean;
};

// The same geometry as a set card, so its slot (utils/columnLayout.ts) fits it.
const HANDLE_TOP = COLL_CARD_BORDER_W + 27;
const memberHandleTop = (i: number) =>
  COLL_CARD_BORDER_W + COLL_HEADER_H + COLL_ROW_LIST_BORDER_W + i * COLL_EXPANDED_ROW + Math.floor(COLL_EXPANDED_ROW / 2);

/** The glyph a token card shows instead of a colour sample (VarCanvasNode), or undefined for a colour. */
function glyphOf(data: Pick<TokenEntry, 'type' | 'dtcgType'>) {
  if (data.dtcgType === 'string') { return <Quote size={14} strokeWidth={1.5} aria-label="Text" />; }
  if (data.type === 'text')       { return <TokenSampleText size={12} />; }
  if (data.type === 'spacing')    { return <MoveVertical size={14} strokeWidth={1.5} />; }
  return undefined;
}

export function ModeSetNode({ data, selected }: NodeProps<Node<ModeSetNodeData>>) {
  const members = data.modeSet?.members ?? [];
  const { expanded, memberColors } = data;
  const colors = memberColors.filter((c): c is string => !!c);
  const glyph = glyphOf(data);
  // The variant the canvas shows sits in front: the first one the filter keeps.
  const front = Math.max(0, members.findIndex(m => !m.disabled));
  const back = front === 0 ? 1 : 0;
  const labelOf = (m: ModeSetMember) => m.labels.join(' ');

  return (
    <>
      {/* The token's own connectors: where a line is drawn to or from it by hand
          while it is folded. Open, each variant has its own instead. */}
      {data.level > 0 && <Connector type="target" id="target" top={HANDLE_TOP} hidden={expanded} />}
      <Connector type="source" id="source" top={HANDLE_TOP} hidden={expanded} />

      {/* Each variant's connectors. Folded they sit under the header, inert, so the
          lines still end somewhere; a filtered-out variant has no lines and none. */}
      {members.map((m, i) => (
        <span key={m.handleId}>
          {data.level > 0 && (
            <Connector type="target" id={m.handleId} hidden={!expanded || m.disabled} top={expanded ? memberHandleTop(i) : HANDLE_TOP} />
          )}
          <Connector type="source" id={m.handleId} hidden={!expanded || m.disabled} top={expanded ? memberHandleTop(i) : HANDLE_TOP} />
        </span>
      ))}

      <BaseNode
        className="mode-set"
        data-selected={selected || undefined}
        style={{ width: data.cardWidth ?? 240 }}
      >
        <div className="mode-set__header">
          {data.isPinned && (
            <Pin className="token-card__pin mode-set__pin" aria-label="Pinned to the canvas" size={10} strokeWidth={1.5} />
          )}

          <div className="mode-set__signifier" title={modeSetCopy.samples(members.map(labelOf))}>
            {glyph ?? [back, front].map(i => members[i] && (
              <span
                key={members[i].handleId}
                className={[
                  'mode-set__dot',
                  i === front ? 'mode-set__dot--front' : 'mode-set__dot--back',
                  members[i].disabled && 'mode-set__dot--disabled',
                ].filter(Boolean).join(' ')}
                style={{ background: memberColors[i] ?? 'transparent' }}
              />
            ))}
          </div>

          <div className="mode-set__titles">
            <EditableField
              value={data.name.replace(/^--/, '')}
              fontSize={14}
              fontWeight={500}
              color={selected ? 'var(--node-name-selected)' : 'var(--node-name-color)'}
              locked={data.editingLocked || !data.onRename}
              onCommit={v => data.onRename?.(`--${v}`)}
            />
            <span className="mode-set__count">{modeSetCopy.count(members.length)}</span>
          </div>

          <CardToggle expanded={expanded} onToggle={() => data.onToggle(data.name)} subject="variants" size={14} />
        </div>

        {expanded && (
          <div className="mode-set__members">
            {members.map((m, i) => (
              <SetMemberRow
                key={m.handleId}
                first={i === 0}
                color={memberColors[i]}
                swatch={!glyph}
                label={m.labels}
                labelKind="chip"
                labelTitle={variantChip.title(labelOf(m))}
                value={m.token.rawValue}
                disabled={m.disabled}
                disabledTitle={modeSetCopy.disabled(labelOf(m))}
                onCommitValue={data.onMemberValue && !data.editingLocked ? v => {
                  const clean = v.trim();
                  if (clean && clean !== m.token.rawValue) { data.onMemberValue!(m, clean); }
                } : undefined}
              />
            ))}
          </div>
        )}

        {/* Folded: one segment per variant, as a set shows its ramp. */}
        {!expanded && colors.length > 1 && (
          <div className="mode-set__strip">
            {members.map((m, i) => (
              <span
                key={m.handleId}
                className={['mode-set__segment', m.disabled && 'mode-set__segment--disabled'].filter(Boolean).join(' ')}
                style={{ background: memberColors[i] ?? 'transparent' }}
              />
            ))}
          </div>
        )}
      </BaseNode>
    </>
  );
}
