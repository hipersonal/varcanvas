import { useEffect, useState } from 'react';
import { getBezierPath, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { edgeButtons, edgeLoop } from '../utils/edgeCopy';

export type EdgeData = {
  onDelete: (edgeId: string, source: string, target: string) => void;
  /** Put a new token between the two ends. Left out where nothing can go between them. */
  onBridge?: (edgeId: string, source: string, target: string) => void;
  /** Drawn faint: a direct link that a converter between the same two sets now explains (VAR-166). */
  faded?: boolean;
  /** Set on the two edges either side of a converter node; severing them untracks it. */
  converterId?: string;
  /** Sums up the member links between two collapsed sets (`links` of them); there is nothing in it to sever. */
  abridged?: boolean;
  links?: number;
  /**
   * Drawn dotted: a value the target takes on in a variant it declares nothing in, through
   * its base declaration (its line from the source's dark value, beside the solid light one).
   */
  inherited?: boolean;
  /** Part of a converter on a loop (its output feeds its own input): drawn in the danger colour, whatever its state. */
  loop?: boolean;
  /** Stepped back while the @import chains are shown, until hovered or selected. */
  muted?: boolean;
};

export function BezierConnectorEdge({
  id,
  source,
  target,
  sourceHandleId,   // the raw token name when source is a collection member; otherwise the
                    // fixed placeholder id 'source' from VarCanvasNode's single handle —
                    // never a real token name, which always starts with '--'
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<Edge<EdgeData>>) {
  const [hovered, setHovered] = useState(false);
  // Severing needs Alt held: a deliberate extra step, so a connection is not lost to a stray click.
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    if (!hovered) { setAlt(false); return; }
    const track = (e: KeyboardEvent) => setAlt(e.altKey);
    window.addEventListener('keydown', track);
    window.addEventListener('keyup', track);
    return () => { window.removeEventListener('keydown', track); window.removeEventListener('keyup', track); };
  }, [hovered]);
  const enter = (e: React.MouseEvent) => { setHovered(true); setAlt(e.altKey); };

  // Where a token can go between the ends, and whether the end to re-point is a member or the card itself.
  const canBridge = !!data?.onBridge && !data?.converterId;
  const from = sourceHandleId && sourceHandleId !== 'source' ? sourceHandleId : source;

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  // Inline styles override React Flow's own CSS cascade — guarantees visibility
  // and wires thickness directly to the two edge-width design tokens.
  // A loop keeps its colour when selected: the width says it is selected, the colour what is wrong.
  const muted        = !!data?.muted && !selected && !hovered;
  const strokeColor  = data?.loop ? 'var(--edge-stroke-loop)' : selected ? 'var(--edge-stroke-selected)'
    : muted ? 'var(--edge-stroke-muted)' : 'var(--edge-stroke-default)';
  const strokeWidth  = selected ? 'var(--edge-stroke-width-selected)' : 'var(--edge-stroke-width-default)';
  // An inherited line stays dotted when hovered or selected: that is what it says.
  const strokeDash   = data?.inherited ? 'var(--edge-stroke-dasharray-inherited)'
    : (selected || hovered) ? 'none' : 'var(--edge-stroke-dasharray-default)';
  const strokeAnim   = (selected || hovered) ? 'none' : undefined;

  return (
    <>
      {/* Visible path — stroke driven by design tokens, not CSS class cascade */}
      <path
        id={id}
        className="react-flow__edge-path"
        d={edgePath}
        style={{
          stroke:           strokeColor,
          strokeWidth,
          strokeDasharray:  strokeDash,
          animation:        strokeAnim,
          ...(data?.faded && !muted && !selected && !hovered ? { opacity: 0.25 } : {}),
        }}
        onMouseEnter={enter}
        onMouseLeave={() => setHovered(false)}
      />

      {/* Wide transparent hit area so hover is easy to trigger */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        onMouseEnter={enter}
        onMouseLeave={() => setHovered(false)}
      >
        {data?.loop && <title>{edgeLoop}</title>}
      </path>

      <EdgeLabelRenderer>
        {hovered && !data?.abridged && (
          <div
            className="nodrag nopan"
            style={{
              position:  'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            onMouseEnter={enter}
            onMouseLeave={() => setHovered(false)}
          >
            {(canBridge || alt) && (
              // One button for both jobs, so Alt turns the plus into the cross in place (graph.css).
              <button
                className={`edge-btn ${alt ? 'edge-btn--delete' : 'edge-btn--create'}`}
                aria-label={alt ? undefined : edgeButtons.bridge}
                title={alt ? (data?.converterId ? edgeButtons.untrack : edgeButtons.sever) : edgeButtons.bridge}
                onClick={() => (alt ? data?.onDelete(id, from, target) : data?.onBridge?.(id, from, target))}
              >
                <Plus className="edge-btn__icon" strokeWidth={2.5} />
              </button>
            )}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}
