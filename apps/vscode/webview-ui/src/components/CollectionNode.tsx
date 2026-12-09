import { useEffect, useRef, useState } from 'react';
import { TokenSampleText } from './TokenSampleText';
import { Pin } from 'lucide-react';
import type { Node, NodeProps } from '@xyflow/react';
import type { TokenEntry } from '../types';
import { SetMemberRow } from './SetMemberRow';
import { BaseNode } from './base-node';
import { Connector } from './Connector';
import { CardToggle } from './CardToggle';
import {
  COLL_CARD_BORDER_W, COLL_EXPANDED_ROW, COLL_HEADER_H, COLL_ROW_LIST_BORDER_W, COLL_SCOPE_LABEL_H,
} from '../utils/columnLayout';
// ── Data interface ─────────────────────────────────────────────────────────

export type CollectionNodeData = {
  id: string;
  prefix: string;
  label: string;
  tokens: TokenEntry[];
  type: 'color' | 'text' | 'spacing' | 'unknown';
  level: number;
  file: string;
  expanded: boolean;
  resolvedColors: (string | undefined)[];
  onToggle: (id: string) => void;
  /** SPIKE01: commit an array rename (label without '--'). Absent = read-only. */
  onRename?: (id: string, newLabel: string) => void;
  /**
   * What each member's row says, in the order of `tokens`, when that is not its name less the set's prefix
   * and its raw value. The Figma plugin gives the member's whole path and, for a link, "→ path".
   * A member's name is then edited whole: the row reports `--` and the new text.
   */
  displayMembers?: ReadonlyArray<{ name: string; value: string }>;
  /** What the card's own label says, when it is not `label`. */
  displayLabel?: string;
  /** Member edit: same contract as VarCanvasNode — 'name' renames the token
      (and every var() reference), 'value' rewrites its raw value. */
  onFieldChange?: (tokenName: string, field: 'name' | 'value', newValue: string) => void;
  /** Card width in canvas px — follows the column's drag-resized width. */
  cardWidth?: number;
  /** Alt-drag-to-collection: this card is the hovered drop target. */
  isDropTarget?: boolean;
  /** Pinned to the canvas by hand: shown whatever the filters say. */
  isPinned?: boolean;
  /**
   * VAR-168: the scope this card's values come from — `light`, `root`,
   * `[data-theme='dark']`. One card per (set, scope), so the card names the
   * one it stands for instead of merging themes into a single ramp. When set,
   * it replaces the light/dark legend, which only makes sense on a card that
   * shows both.
   */
  scopeLabel?: string;
  /**
   * What this set is derived from, shown in place of the token count — e.g.
   * `global-blue-* (reversed)` for a set produced by a converter.
   */
  sourceLabel?: string;
};

// Handle `top` is relative to the node's own bounding box, which starts at
// the OUTER edge of the card's 1px border — every offset below must include
// CARD_BORDER_W or handles land 1px above the row they're meant to align with.
const CARD_BORDER_W = COLL_CARD_BORDER_W;

// Collapsed: handles align with the header row mid-point (border + 9px padding + 36px row / 2)
const HANDLE_TOP = CARD_BORDER_W + 27;

// Expanded: header is 54px tall (9 + 36 + 9), then 1px border.
// A scoped card (VAR-168) inserts its scope label above the rows.
// Each row has a fixed height of 22px (box-sizing: border-box — its own inter-row
// border is absorbed inside that 22px, not added on top), so rows sit at a flat
// 22px pitch. The row LIST wrapper has one more top border (1px) before row 0.
// Center of row i = border + 54 + [scope 23] + 1 + i * 22 + 11
// These are the numbers the column layout reserves room by (utils/columnLayout.ts),
// imported rather than copied so the card and its slot cannot drift apart.
const EXPANDED_HEADER_H   = COLL_HEADER_H;
const EXPANDED_ROW_H      = COLL_EXPANDED_ROW;
const ROW_LIST_BORDER_W   = COLL_ROW_LIST_BORDER_W;   // the row-list wrapper's own top border, before row 0
const SCOPE_LABEL_H       = COLL_SCOPE_LABEL_H;       // 22px row + 1px top border

function memberHandleTop(i: number, hasScopeLabel: boolean): number {
  return CARD_BORDER_W + EXPANDED_HEADER_H + (hasScopeLabel ? SCOPE_LABEL_H : 0)
    + ROW_LIST_BORDER_W + i * EXPANDED_ROW_H + Math.floor(EXPANDED_ROW_H / 2);
}

// ── Scheme swatches ─────────────────────────────────────────────────────────
//
// The two over-imposed circles are the signifier for a light/dark pairing: front
// circle = light-scheme sample, back circle = its dark-scheme counterpart.
//
// The dark scheme of a set is NOT derived here. Reversing the light ramp was
// once drawn as a guess at it, and was wrong whenever the project's dark values
// were anything but a literal mirror. What relates the two is a tracked Set
// Reversal converter (VAR-166), found by comparing the sets the files declare.

// The swatch is SchemeDot (SetMemberRow.tsx), shared with every set card.

// ── CollectionNode ─────────────────────────────────────────────────────────

export function CollectionNode({ data, selected }: NodeProps<Node<CollectionNodeData>>) {
  const { label, tokens, expanded, resolvedColors, onToggle, onRename, onFieldChange } = data;
  const colors = resolvedColors.filter((c): c is string => !!c);

  const isColorArray = data.type === 'color' && colors.length > 1;
  const hasScopeLabel = expanded && !!data.scopeLabel;

  // ── SPIKE01: inline array rename (double-click the label) ────────────────
  const [editing, setEditing] = useState(false);
  const [draft, setDraft]     = useState(label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!editing) { setDraft(label); } }, [label, editing]);
  useEffect(() => { if (editing) { inputRef.current?.select(); } }, [editing]);

  const commitRename = () => {
    setEditing(false);
    const next = draft.trim().replace(/^--/, '');
    if (next && next !== label && /^[\w-]+$/.test(next)) {
      onRename?.(data.id, next);
    } else {
      setDraft(label);
    }
  };

  // Header signifier: one sample taken ⅓ into the ramp, off-centre so it reads
  // distinctly on symmetric ramps. It shows THIS card's scheme and nothing
  // else — a card is one scope now (VAR-168), and the second circle that used
  // to sit behind it was this ramp reversed, i.e. a guess at what dark might
  // be, drawn as though it were the project's dark value.
  const swatch = colors[Math.floor(colors.length / 3)];

  return (
    <>
      {/* ── Set-level connectors ─────────────────────────────────────────────
           The card's own pair, for relationships that belong to the SET rather
           than to any one member: a converter reads a whole ramp and writes a
           whole ramp, and "this set derives from that set" has no member to
           land on. Member handles are keyed by token name, which is always
           `--`-prefixed, so the plain ids cannot collide with them — and using
           the same `target`/`source` ids as every other node type means an edge
           builder does not need to know what kind of node it is connecting.

           Both sides render unconditionally, including on a primitive set: a
           set produced by a converter may hold nothing but literals and still
           be the thing the converter writes to, so gating the entry point on
           `level > 0` (as the per-member handles do) would block exactly the
           case this exists for. */}
      <Connector type="target" id="target" hierarchy="set" top={HANDLE_TOP} />
      <Connector type="source" id="source" hierarchy="set" top={HANDLE_TOP} />

      {/* ── Per-member target handles (entry connectors) ──────────────────────
           Every member row gets its own entry point, mirroring the source side:
           collapsed → stacked at HANDLE_TOP so incoming edges converge at the
           header; expanded → aligned with the member's row so each bezier lands
           on its own row. Primitive-level arrays receive nothing (no refs), so
           entry connectors only render for level > 0.

           Collapsed, the circles are not painted and cannot be dragged from or
           onto: the lines still end at them, so they look like they leave the
           set's diamond, but joining by hand is the diamond's job alone.       */}
      {data.level > 0 && tokens.map((t, i) => (
        <Connector
          key={`in-${t.name}`}
          type="target"
          id={t.name}
          hidden={!expanded}
          top={expanded ? memberHandleTop(i, hasScopeLabel) : HANDLE_TOP}
        />
      ))}

      {/* ── Per-member source handles ─────────────────────────────────────────
           Collapsed → all stacked at HANDLE_TOP so edges converge at the header.
           Expanded  → spread to the vertical center of each member row.        */}
      {tokens.map((t, i) => (
        <Connector
          key={t.name}
          type="source"
          id={t.name}
          hidden={!expanded}
          top={expanded ? memberHandleTop(i, hasScopeLabel) : HANDLE_TOP}
        />
      ))}

      {/* ── Card ─────────────────────────────────────────────────────────────── */}
      <BaseNode style={{
        width:                data.cardWidth ?? 240,
        background:           data.isDropTarget
          ? 'var(--surface-node-active)'
          : selected ? 'var(--node-card-bg-selected)' : 'var(--node-card-bg)',
        backdropFilter:       'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        border:               data.isDropTarget
          ? '1.5px dashed var(--seed-primary)'
          : selected ? '1px solid var(--node-card-border-selected)' : '1px solid var(--node-card-border)',
        borderRadius:         4,
        boxSizing:            'border-box',
        boxShadow:            selected
          ? 'var(--node-card-shadow-selected)'
          : 'var(--node-card-shadow)',
        cursor:     'default',
        transition: 'background 0.15s, box-shadow 0.15s',
        overflow:   'hidden',
      }}>

        {/* ── Header row ───────────────────────────────────────── */}
        {/* No onClick here — clicking the body selects the node via React Flow.
            Only the chevron button toggles expand/collapse.                  */}
        <div
          style={{
            display:    'flex',
            alignItems: 'center',
            gap:        'var(--spacing-8)',
            padding:    '9px 12px',
            userSelect: 'none',
            position:   'relative',
          }}
        >
          {data.isPinned && (
            <Pin
              className="token-card__pin"
              aria-label="Pinned to the canvas"
              size={10}
              strokeWidth={1.5}
              style={{ position: 'absolute', top: 'var(--space2-4)', right: 'var(--space2-4)', color: 'var(--seed-primary)' }}
            />
          )}
          {/* Scheme signifier — one sample from this card's own ramp. */}
          <div style={{
            width: 24, height: 24, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--node-value-color)',
          }}>
            {data.type === 'text' ? (
              // A font set has no colour to sample, so it shows the same "Aa"
              // specimen its member cards do rather than an empty ring.
              <TokenSampleText size={12} />
            ) : (
              <div style={{
                width:        17,
                height:       17,
                borderRadius: '50%',
                background:   swatch ?? 'transparent',
                border:       '2px solid var(--node-swatch-border)',
              }} />
            )}
          </div>

          {/* Label + count */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
            {editing ? (
              <input
                ref={inputRef}
                className="nodrag"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={e => {
                  e.stopPropagation();
                  if (e.key === 'Enter')  { commitRename(); }
                  if (e.key === 'Escape') { setDraft(label); setEditing(false); }
                }}
                onClick={e => e.stopPropagation()}
                style={{
                  fontFamily:   'var(--font-code-small-family)',
                  fontSize:     'var(--font-code-small-size)',
                  fontWeight:   'var(--font-code-small-weight)' as React.CSSProperties['fontWeight'],
                  color:        'var(--node-name-color)',
                  background:   'var(--surface-workspace)',
                  border:       'var(--border-thickness) solid var(--outline-selected)',
                  borderRadius: 'var(--spacing-2)',
                  padding:      '0 var(--spacing-3)',
                  minWidth:     0,
                  width:        '100%',
                  outline:      'none',
                  lineHeight:   1.3,
                }}
              />
            ) : (
              <span
                onDoubleClick={e => {
                  if (!onRename) { return; }
                  e.stopPropagation();
                  setEditing(true);
                }}
                title={onRename ? 'Double-click to rename the whole array' : undefined}
                style={{
                  fontFamily:   "'JetBrains Mono', monospace",
                  fontSize:     14,
                  fontWeight:   500,
                  color:        selected ? 'var(--node-name-selected)' : 'var(--node-name-color)',
                  whiteSpace:   'nowrap',
                  overflow:     'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight:   1.3,
                  cursor:       onRename ? 'text' : undefined,
                }}
              >
                {data.displayLabel ?? label}
              </span>
            )}
            <span style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize:   11,
              fontWeight: 500,
              color:      'var(--node-value-color)',
              lineHeight: 1.3,
            }}>
              {data.sourceLabel ?? `${tokens.length} tokens`}
            </span>
          </div>

          {/* Chevron — sole expand/collapse trigger */}
          <CardToggle expanded={expanded} onToggle={() => onToggle(data.id)} subject="members" size={14} />
        </div>

        {/* ── Scope label (VAR-168) ──────────────────────────────
             Names the theme/selector this card's values live in. Mirrored by
             SCOPE_LABEL_H and collHeight() in utils/columnLayout.ts.                        */}
        {expanded && data.scopeLabel && (
          <div style={{
            display:    'flex',
            alignItems: 'center',
            height:     22,
            boxSizing:  'border-box',
            padding:    '0 12px',
            borderTop:  '1px solid var(--node-card-border)',
            userSelect: 'none',
          }}>
            <span style={{
              fontFamily:   'Inter, sans-serif',
              fontSize:     12,
              fontWeight:   600,
              lineHeight:   '22px',
              color:        'var(--text-secondary)',
              whiteSpace:   'nowrap',
              overflow:     'hidden',
              textOverflow: 'ellipsis',
            }}>
              {data.scopeLabel}
            </span>
          </div>
        )}

        {/* ── Expanded token rows ───────────────────────────────── */}
        {expanded && (
          <div style={{ borderTop: '1px solid var(--node-card-border)' }}>
            {tokens.map((t, i) => {
              const shown = data.displayMembers?.[i];
              const step = shown?.name ?? t.name.replace(data.prefix + '-', '');
              return (
                <SetMemberRow
                  key={t.name}
                  first={i === 0}
                  color={resolvedColors[i]}
                  label={step}
                  value={shown?.value ?? t.rawValue}
                  // Renaming a step rewrites the decl + every var() ref.
                  onCommitLabel={onFieldChange ? v => {
                    if (shown) {
                      const whole = v.trim();
                      if (whole && whole !== step) { onFieldChange(t.name, 'name', `--${whole}`); }
                      return;
                    }
                    const clean = v.trim().replace(/^--/, '').replace(new RegExp(`^${data.prefix.replace(/^--/, '')}-`), '');
                    if (clean && clean !== step) { onFieldChange(t.name, 'name', `${data.prefix}-${clean}`); }
                  } : undefined}
                  // Commits through the same pipeline as single tokens.
                  onCommitValue={onFieldChange ? v => {
                    const clean = v.trim();
                    if (clean && clean !== t.rawValue) { onFieldChange(t.name, 'value', clean); }
                  } : undefined}
                />
              );
            })}
          </div>
        )}

        {/* ── Shade strip (collapsed only) ───────────────────────
             This card's ramp. The mirrored strip that used to sit below it
             was this same ramp reversed — a guess at the dark scheme, not
             the project's dark values, which now have a card of their own. */}
        {!expanded && colors.length > 1 && (
          <div style={{
            display:   'flex',
            height:    4,
            overflow:  'hidden',
            borderTop: '1px solid var(--node-card-border)',
          }}>
            {colors.map((c, i) => (
              <div key={i} style={{ flex: 1, background: c }} />
            ))}
          </div>
        )}
      </BaseNode>
    </>
  );
}
