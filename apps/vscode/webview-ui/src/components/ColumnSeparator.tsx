import { useRef, useState } from 'react';
import { GripVertical, Plus } from 'lucide-react';

// ── ColumnSeparator ────────────────────────────────────────────────────────
//
// The divider that follows each column (VAR-162). Built from `columnSeparator`
// (Figma "Comps", node 563:9687): a full-height rule with a grip at its middle
// and a "+" button at each end.
//
// It replaces GripHandle's short 56px tab. The whole rule is the drag surface,
// so a column can be resized from anywhere down its length rather than only
// where the tab happens to sit — which is the point of the ticket, since the
// tab was invisible until hovered and easy to miss entirely on a tall canvas.

interface Props {
  /**
   * Resize the column this separator follows. Delta is in screen px. Omitted
   * for the one separator that precedes column 0 — there is no column to its
   * left to resize, so it draws as a plain line with no grip or drag cursor,
   * leaving only the "+" buttons live.
   */
  onResize?: (deltaPx: number) => void;
  /** Rendered when this separator can add a column; the "+" buttons are its affordance. */
  onAddColumn?: () => void;
  /** Label for the add button, so the tooltip can say where the column lands. */
  addLabel?: string;
}

const HIT_WIDTH   = 12;   // generous grab zone around the 1px rule
const BUTTON_SIZE = { w: 25, h: 24 };

/**
 * At rest the separator is barely there — it sits between every pair of
 * columns, so at full strength a canvas of six columns reads as a set of
 * fenced-off lanes rather than one field of tokens. Hovering brings the whole
 * thing up to full strength in the accent colour, which is also the signal
 * that it can be grabbed.
 */
const REST_OPACITY = 0.25;

function AddButton({ onClick, label, active }: { onClick: () => void; label: string; active: boolean }) {
  return (
    <button
      className="nopan nodrag"
      aria-label={label}
      title={label}
      onClick={e => { e.stopPropagation(); onClick(); }}
      onMouseDown={e => e.stopPropagation()}   // never starts a resize drag
      style={{
        width:          BUTTON_SIZE.w,
        height:         BUTTON_SIZE.h,
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
        padding:        0,
        background:     'var(--node-card-bg)',
        border:         `1px solid ${active ? 'var(--seed-primary)' : 'var(--outline-subdued)'}`,
        borderRadius:   4,
        color:          active ? 'var(--seed-primary)' : 'var(--icon-secondary)',
        cursor:         'pointer',
        pointerEvents:  'all',
        flexShrink:     0,
        transition:     'border-color 0.12s, color 0.12s',
      }}
    >
      <Plus size={12} strokeWidth={2} />
    </button>
  );
}

export function ColumnSeparator({ onResize, onAddColumn, addLabel = 'Add column' }: Props) {
  const startX = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered]   = useState(false);

  const beginResize = (e: React.MouseEvent) => {
    if (!onResize) { return; }
    e.preventDefault();
    e.stopPropagation();
    startX.current = e.clientX;
    setDragging(true);
    document.body.style.cursor     = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (ev: MouseEvent) => {
      onResize(ev.clientX - startX.current);
      startX.current = ev.clientX;
    };
    const onMouseUp = () => {
      setDragging(false);
      document.body.style.cursor     = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup',   onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup',   onMouseUp);
  };

  const active = hovered || dragging;

  return (
    <div
      data-column-separator=""
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position:       'absolute',
        top:            0,
        bottom:         0,
        width:          HIT_WIDTH,
        display:        'flex',
        flexDirection:  'column',
        alignItems:     'center',
        justifyContent: 'space-between',
        pointerEvents:  'none',
        opacity:        active ? 1 : REST_OPACITY,
        transition:     'opacity 0.12s ease',
      }}
    >
      {onAddColumn
        ? <AddButton onClick={onAddColumn} label={addLabel} active={active} />
        : <span style={{ height: BUTTON_SIZE.h }} />}

      {/* The rule itself is the drag surface: one hit area spanning the gap
          between the buttons, with the hairline drawn down its centre. */}
      <div
        role={onResize ? 'separator' : undefined}
        aria-orientation={onResize ? 'vertical' : undefined}
        aria-label={onResize ? 'Resize column' : undefined}
        onMouseDown={onResize ? beginResize : undefined}
        style={{
          flex:           1,
          width:          HIT_WIDTH,
          display:        'flex',
          flexDirection:  'column',
          alignItems:     'center',
          justifyContent: 'center',
          cursor:         onResize ? 'col-resize' : 'default',
          pointerEvents:  onResize ? 'all' : 'none',
        }}
      >
        <div style={{
          flex:       1,
          width:      active ? 2 : 1,
          background: active ? 'var(--seed-primary)' : 'var(--outline-sidebars)',
          transition: 'background 0.12s, width 0.12s',
        }} />

        {/* Grip: the signifier that the rule is draggable. Drawn at rest rather
            than conjured on hover — faint is discoverable, absent is not, and
            the tab it replaces was invisible until the pointer found it.
            Skipped entirely when there's nothing to drag (the leading edge). */}
        {onResize && (
          <div style={{
            display:        'flex',
            alignItems:     'center',
            justifyContent: 'center',
            width:          16,
            height:         16,
            flexShrink:     0,
            borderRadius:   3,
            background:     'var(--node-card-bg)',
            color:          active ? 'var(--seed-primary)' : 'var(--icon-secondary)',
            transition:     'color 0.12s',
          }}>
            <GripVertical size={12} strokeWidth={2} />
          </div>
        )}

        <div style={{
          flex:       1,
          width:      active ? 2 : 1,
          background: active ? 'var(--seed-primary)' : 'var(--outline-default)',
          transition: 'background 0.12s, width 0.12s',
        }} />
      </div>

      {onAddColumn
        ? <AddButton onClick={onAddColumn} label={addLabel} active={active} />
        : <span style={{ height: BUTTON_SIZE.h }} />}
    </div>
  );
}
