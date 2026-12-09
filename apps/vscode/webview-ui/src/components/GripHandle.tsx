import { useRef, useState } from 'react';

interface Props {
  onResize: (delta: number) => void;
  /** Called when a drag, or a run of arrow-key presses, begins: the moment to read the size it will change. */
  onResizeStart?: () => void;
  /** Names the bar for assistive technology. */
  label?: string;
  /** `x` (default) resizes sideways, a vertical bar; `y` resizes up and down, a horizontal bar. */
  axis?: 'x' | 'y';
}

/** Arrow-key step, in pixels; Shift takes the larger one. */
const KEY_STEP = 8;
const KEY_STEP_BIG = 32;

export function GripHandle({ onResize, onResizeStart, label, axis = 'x' }: Props) {
  const vertical = axis === 'y';
  const startX  = useRef(0);
  const [active, setActive] = useState(false);
  const [hover,  setHover]  = useState(false);

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    startX.current = vertical ? e.clientY : e.clientX;
    setActive(true);
    onResizeStart?.();
    // Lets the layout follow the pointer with no easing (a width transition would lag behind it).
    document.body.classList.add('is-resizing');
    document.body.style.cursor    = vertical ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (ev: MouseEvent) => {
      const pos = vertical ? ev.clientY : ev.clientX;
      onResize(pos - startX.current);
      startX.current = pos;
    };
    const onMouseUp = () => {
      setActive(false);
      document.body.classList.remove('is-resizing');
      document.body.style.cursor    = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup',   onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup',   onMouseUp);
  };

  // The arrows that grow the thing the bar sits beside: right and down push the edge that way.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const grow = vertical ? 'ArrowDown' : 'ArrowRight';
    const shrink = vertical ? 'ArrowUp' : 'ArrowLeft';
    if (e.key !== grow && e.key !== shrink) { return; }
    e.preventDefault();
    onResizeStart?.();
    onResize((e.shiftKey ? KEY_STEP_BIG : KEY_STEP) * (e.key === grow ? 1 : -1));
  };

  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      aria-label={label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseDown={onMouseDown}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...(vertical ? { height: 4, alignSelf: 'stretch' } : { width: 4, alignSelf: 'stretch' }),
        flexShrink: 0,
        cursor:     vertical ? 'row-resize' : 'col-resize',
        background: (active || hover) ? 'var(--seed-primary)' : 'var(--transparent-10-light)',
        userSelect: 'none',
        zIndex:     10,
        transition: 'background 0.15s ease',
        outlineOffset: -2,
      }}
    />
  );
}
