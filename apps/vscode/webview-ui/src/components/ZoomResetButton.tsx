import { ControlButton, useReactFlow } from '@xyflow/react';

/** The "100" button among the zoom controls. Must render inside <ReactFlow> to reach its viewport. */
export function ZoomResetButton() {
  const { zoomTo } = useReactFlow();
  return (
    <ControlButton onClick={() => zoomTo(1, { duration: 200 })} title="Reset zoom to 100%">
      <span style={{ fontSize: 9, fontWeight: 600, fontFamily: 'Inter, sans-serif', lineHeight: 1 }}>
        100
      </span>
    </ControlButton>
  );
}
