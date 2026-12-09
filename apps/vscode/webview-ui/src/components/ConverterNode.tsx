import { ArrowDownUp } from 'lucide-react';
import type { Node, NodeProps } from '@xyflow/react';
import { BaseNode } from './base-node';
import { Connector } from './Connector';

// ── ConverterNode ──────────────────────────────────────────────────────────
//
// A transform sitting between two sets: reads one, writes another. "Set
// Reversal" maps a light ramp onto its dark counterpart by inverting the step
// order (50↔950), which is VAR-166's job and the reason VAR-168 had to split
// light and dark into separate cards first — a converter needs two visible
// sides to map between.
//
// A converter never folds — it is one compact row with nothing under it — so it
// draws no expand / collapse control (see CardToggle's `expandable`). Its menu
// (pause, untrack…) opens from a right-click on the card.
//
// Built from `Set Reversal mockup` (Figma "Comps", node 628:17837): the
// Token-Type=Converter variant of TokenFlowNode — a single compact row, no
// body, 180×54 at default width.
//
// Connector placement follows this codebase, NOT the mockup: Figma cannot put
// connection points at arbitrary positions, so its bezier endpoints are
// approximations. One target on the left, one source on the right, same
// styles as every other node.

export type ConverterNodeData = {
  /** What the converter does, e.g. "Set Reversal". */
  label: string;
  /** Secondary line — the value or set it currently operates on. */
  detail?: string;
  /** A third line when the converter needs attention; absent while it is in sync. */
  status?: { text: string; tone: 'ok' | 'warn' | 'muted' };
  /** The tracked converter this node draws — what its menu acts on. */
  converterId?: string;
  cardWidth?: number;
};

export function ConverterNode({ data, selected }: NodeProps<Node<ConverterNodeData>>) {
  return (
    <>
      <Connector type="target" id="target" hierarchy="set" />

      <BaseNode style={{
        display:              'flex',
        flexDirection:        'row',
        alignItems:           'center',
        gap:                  'var(--space2-8)',
        width:                data.cardWidth ?? 180,
        minHeight:            54,
        padding:              'var(--space2-8) var(--space2-8)',
        background:           selected ? 'var(--node-card-bg-selected)' : 'var(--node-card-bg)',
        backdropFilter:       'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        border:               selected ? '1px solid var(--node-card-border-selected)' : '1px solid var(--node-card-border)',
        borderRadius:         'var(--nodes-roundness)',
        boxSizing:            'border-box',
        boxShadow:            selected ? 'var(--node-card-shadow-selected)' : 'var(--node-card-shadow)',
        cursor:               'default',
        transition:           'background 0.15s, box-shadow 0.15s',
      }}>

        {/* `node-reverse` in Figma: the transform's glyph on a soft disc. */}
        <div style={{
          width: 24, height: 24, flexShrink: 0, borderRadius: '50%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--sidebar-active-bg)',
          color: 'var(--icon-secondary)',
        }}>
          <ArrowDownUp size={14} strokeWidth={1.5} />
        </div>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)' }}>
          <span style={{
            fontFamily:   'Inter, sans-serif',
            fontSize:     15,
            fontWeight:   500,
            lineHeight:   '21px',
            color:        selected ? 'var(--node-name-selected)' : 'var(--node-name-color)',
            overflow:     'hidden',
            textOverflow: 'ellipsis',
            whiteSpace:   'nowrap',
          }}>
            {data.label}
          </span>
          {data.detail && (
            <span style={{
              fontFamily:   "'JetBrains Mono', monospace",
              fontSize:     11,
              fontWeight:   500,
              lineHeight:   '14px',
              color:        'var(--node-value-color)',
              overflow:     'hidden',
              textOverflow: 'ellipsis',
              whiteSpace:   'nowrap',
            }}>
              {data.detail}
            </span>
          )}
          {data.status && (
            <span
              role="status"
              style={{
                fontFamily:   'Inter, sans-serif',
                fontSize:     11,
                fontWeight:   500,
                lineHeight:   '14px',
                color:        data.status.tone === 'warn' ? 'var(--color-action-danger)' : 'var(--node-value-color)',
                overflow:     'hidden',
                textOverflow: 'ellipsis',
                whiteSpace:   'nowrap',
              }}
            >
              {data.status.text}
            </span>
          )}
        </div>

      </BaseNode>

      <Connector type="source" id="source" hierarchy="set" />
    </>
  );
}
