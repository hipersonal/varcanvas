import { useEffect } from 'react';
import { useReactFlow } from '@xyflow/react';

/**
 * Brings the view back to the maximum zoom when the maximum is lowered below where the view is:
 * React Flow keeps the new limit for the next zoom, and leaves the one it is at. Renders nothing;
 * place it inside <ReactFlow>.
 */
export function ClampZoom({ maxZoom }: { maxZoom: number }) {
  const rf = useReactFlow();
  useEffect(() => {
    if (rf.getZoom() > maxZoom) { void rf.zoomTo(maxZoom, { duration: 150 }); }
  }, [maxZoom, rf]);
  return null;
}
