// Minimap — canonical canvas overview, a sibling of NewTokenButton: markup here,
// appearance in Minimap.css (classes, tokens, states).
//
// Must render inside <ReactFlow>. Whether it is shown, and whether it is pinned,
// is the canvas corner's to say (CanvasCorner.tsx): the zoom controls beside it
// share the same state. It is also a control: drag inside it to pan the canvas,
// scroll over it to zoom.

import { MiniMap, type Node } from '@xyflow/react';
import { Pin } from 'lucide-react';
import { refColor } from './VarCanvasNode';
import { minimap as copy } from '../utils/minimapCopy';
import './Minimap.css';

/** Pixel size of the map. xyflow derives its viewBox from numbers, so it can't be a CSS length. */
const WIDTH  = 180;
const HEIGHT = 120;

/**
 * Cards are tinted by tier, the same colours their value text uses. A file group's panel is
 * only the ground the cards sit on, so it takes no colour of its own: drawn as a card it
 * would be the loudest shape on the map.
 */
export const minimapNodeColor = (node: Pick<Node, 'type' | 'data'>): string =>
  node.type === 'fileGroupNode'
    ? 'var(--color-transparent)'
    : refColor((node.data as { level?: number } | undefined)?.level ?? 0);

export interface MinimapProps {
  visible:     boolean;
  pinned:      boolean;
  onTogglePin: () => void;
  id?:         string;
}

export function Minimap({ visible, pinned, onTogglePin, id = 'ta-minimap' }: MinimapProps) {
  return (
    <div
      id={id}
      className={`minimap${visible ? ' is-visible' : ''}`}
      role="region"
      aria-label={copy.label}
      aria-hidden={!visible}
      // The pane pans and rubber-bands on mouse-down; the minimap must not start either.
      onMouseDown={e => e.stopPropagation()}
    >
      <MiniMap
        nodeColor={minimapNodeColor} nodeStrokeWidth={0} nodeBorderRadius={2}
        pannable zoomable
        // xyflow lays its MiniMap out as a panel; the host owns the position.
        style={{ position: 'static', margin: 0, width: WIDTH, height: HEIGHT, background: 'transparent' }}
      />
      <button
        id={`${id}-pin`}
        type="button"
        className="minimap-pin"
        aria-pressed={pinned}
        aria-label={pinned ? copy.unpin : copy.pin}
        title={pinned ? copy.unpin : copy.pin}
        tabIndex={visible ? 0 : -1}
        onClick={onTogglePin}
      >
        <Pin size={12} strokeWidth={1.5} />
      </button>
    </div>
  );
}
