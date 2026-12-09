import { Position, useNodeConnections, type HandleProps } from '@xyflow/react';
import { BaseHandle } from './base-handle';

// Connector — the point where a line leaves or enters a card. Built from the
// Figma `Connector` component set (Comps, node 53:346):
//
//   Hierarchy=Single  an 8px circle: a lone token, or one member of a set.
//   Hierarchy=Set     a 17px diamond: the set as a whole.
//   Type=Trailing     an output (right side) with nothing attached: grey.
//   Type=Leading      an input (left side) with nothing attached: pale, outlined.
//   Type=Connected    a line is attached: blue.
//
// Which kind a connector is decides what it may be joined to — diamonds to
// diamonds, circles to circles (see utils/connectionRules.ts).

export type ConnectorHierarchy = 'single' | 'set';

export interface ConnectorProps extends Omit<HandleProps, 'position' | 'style'> {
  hierarchy?: ConnectorHierarchy;
  /** Offset from the card's top edge, in px. */
  top?:       number | string;
  /**
   * Drawn but inert: no line can be dragged from or onto it, and it is not
   * painted. A collapsed set keeps its members' connectors so their lines still
   * have somewhere to end; those lines then visibly leave from the diamond.
   */
  hidden?:    boolean;
}

const SINGLE_SIZE = 8;
const SET_SIZE    = 17;

/** The diamond's outline, inset half the stroke so it is not clipped by its own box. */
const DIAMOND_POINTS = `${SET_SIZE / 2},0.5 ${SET_SIZE - 0.5},${SET_SIZE / 2} ${SET_SIZE / 2},${SET_SIZE - 0.5} 0.5,${SET_SIZE / 2}`;

export function Connector({
  type, id, hierarchy = 'single', top, hidden = false, isConnectable, ...rest
}: ConnectorProps) {
  const attached  = useNodeConnections({ handleType: type, handleId: id ?? undefined }).length > 0;
  const isSource  = type === 'source';
  const state     = attached ? '' : '-idle';
  const bg        = `var(--handle-${isSource ? 'source' : 'target'}-bg${state})`;
  const border    = attached || isSource
    ? `var(--handle-${isSource ? 'source' : 'target'}-border)`
    : 'var(--handle-target-border-idle)';

  const common: React.CSSProperties = {
    top,
    ...(hidden ? { opacity: 0, pointerEvents: 'none' } : {}),
  };

  return (
    <BaseHandle
      {...rest}
      type={type}
      id={id}
      position={isSource ? Position.Right : Position.Left}
      isConnectable={hidden ? false : isConnectable}
      data-hierarchy={hierarchy}
      data-connected={attached}
      style={hierarchy === 'set'
        ? { ...common, width: SET_SIZE, height: SET_SIZE, background: 'transparent', border: 'none', borderRadius: 0 }
        : { ...common, width: SINGLE_SIZE, height: SINGLE_SIZE, background: bg, border: `1px solid ${border}` }}
    >
      {hierarchy === 'set' && (
        <svg
          width={SET_SIZE} height={SET_SIZE} viewBox={`0 0 ${SET_SIZE} ${SET_SIZE}`}
          aria-hidden="true" style={{ display: 'block', pointerEvents: 'none' }}
        >
          <polygon points={DIAMOND_POINTS} fill={bg} stroke={border} strokeWidth={1} strokeLinejoin="miter" />
        </svg>
      )}
    </BaseHandle>
  );
}
