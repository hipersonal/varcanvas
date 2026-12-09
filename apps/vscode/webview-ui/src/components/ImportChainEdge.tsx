// ImportChainEdge — one @import between two file groups (VAR-172), a sibling of
// BezierConnectorEdge drawn in brick so it never reads as a token reference.
//
// Within a column the line loops round the left of the two brackets, hugging the
// gutter, so a column's chain reads like the bracket it joins. Between columns it
// is an ordinary bezier. It is a row of beads at rest — a chain, and lighter than
// the lines between tokens — and turns solid under the pointer, with a tooltip
// saying which file imports which. The arrow points at the file being imported:
// the one that loads first.

import { useState } from 'react';
import { getBezierPath, Position, type Edge, type EdgeProps } from '@xyflow/react';
import type { ImportChainData } from '../utils/importChains';
import { importChainCopy } from '../utils/importChainCopy';

/** How far a loop reaches into the gutter: a cubic's bulge is ¾ of its control offset. */
const LOOP_MIN = 24;
const LOOP_MAX = 40;
const ARROW = 6;

/** The path of a loop round the left of two brackets in one column. */
export function loopPath(sx: number, sy: number, tx: number, ty: number): string {
  const reach = Math.min(LOOP_MAX, LOOP_MIN + Math.abs(ty - sy) * 0.08);
  return `M ${sx},${sy} C ${sx - reach},${sy} ${tx - reach},${ty} ${tx},${ty}`;
}

/** An arrowhead with its tip on the target, pointing into the bracket from the side the line arrives. */
export function arrowPath(tx: number, ty: number, side: Position): string {
  const back = side === Position.Right ? ARROW : -ARROW;   // arriving at the right edge, it points left
  return `M ${tx},${ty} L ${tx + back},${ty - ARROW / 2} L ${tx + back},${ty + ARROW / 2} Z`;
}

export function ImportChainEdge({
  sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data,
}: EdgeProps<Edge<ImportChainData>>) {
  const [hovered, setHovered] = useState(false);
  const d = data?.loop
    ? loopPath(sourceX, sourceY, targetX, targetY)
    : getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })[0];
  const colour = hovered ? 'var(--edge-import-stroke-hover)' : 'var(--edge-import-stroke)';
  const title = data ? importChainCopy.line(data.from, data.to, data.via, data.layer, data.conditions) : '';

  return (
    <g
      className="import-chain"
      data-testid="import-chain"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <title>{title}</title>
      {/* What the pointer finds: wider than the beads, which would be hard to hit. */}
      <path d={d} fill="none" stroke="transparent" strokeWidth={12} style={{ pointerEvents: 'stroke' }} />
      <path
        d={d}
        fill="none"
        style={{
          stroke:          colour,
          strokeWidth:     'var(--edge-stroke-width-default)',
          strokeLinecap:   'round',
          strokeDasharray: hovered ? 'none' : 'var(--edge-import-dasharray)',
          pointerEvents:   'none',
        }}
      />
      {/* The importing file's end: a bead a little larger than the chain's own. */}
      <circle cx={sourceX} cy={sourceY} r={2.5} style={{ fill: colour, pointerEvents: 'none' }} />
      <path d={arrowPath(targetX, targetY, targetPosition)} style={{ fill: colour, pointerEvents: 'none' }} />
    </g>
  );
}
