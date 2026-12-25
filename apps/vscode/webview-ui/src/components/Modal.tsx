import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';

interface Props {
  title: string;
  open: boolean;
  onClose: () => void;
  theme?: 'light' | 'dark';
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** Panel width in px. Defaults to 447 (single-column). Wider modals (e.g. the
   *  two-column shade generator) pass a larger value. */
  width?: number;
  /** When true the body region has no padding/scroll wrapper — the child owns
   *  its full bleed layout (used by the two-column shade generator). */
  flushBody?: boolean;
}

// ── Theme tokens ───────────────────────────────────────────────────────────

const TOKENS = {
  light: {
    panelBg:    'rgba(255, 255, 255, 0.82)',
    border:     '1px solid #a2a8b2',
    shadow:     '0px 8px 8px 0px rgba(64, 71, 81, 0.16)',
    titleColor: 'var(--text-primary)',
    textColor:  'var(--text-primary)',
  },
  dark: {
    panelBg:    'rgba(0, 0, 0, 0.75)',
    border:     '1px solid var(--borders)',
    shadow:     '0px 8px 8px 0px rgba(241, 243, 251, 0.16)',
    titleColor: 'var(--text-primary)',
    textColor:  'var(--text-primary)',
  },
} as const;

// ── Modal ──────────────────────────────────────────────────────────────────

export function Modal({ title, open, onClose, theme = 'light', children, footer, width = 447, flushBody = false }: Props) {
  const t = TOKENS[theme];

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      data-theme={theme}
      onClick={onClose}
      style={{
        position:       'fixed',
        inset:          0,
        background:     'var(--overlay-scrim)',
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
        zIndex:         1000,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width,
          maxWidth:             'calc(100vw - var(--space2-32))',
          maxHeight:            'calc(100vh - var(--space2-32))',
          display:              'flex',
          flexDirection:        'column',
          gap:                  'var(--spacing-13)',
          padding:              'var(--modal-padding)',
          borderRadius:         4,
          border:               t.border,
          background:           t.panelBg,
          boxShadow:            t.shadow,
          overflow:             'hidden',
        }}
      >
        {/* ── Header ─────────────────────────────────────────────── */}
        <div style={{
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'space-between',
          flexShrink:     0,
        }}>
          <span style={{
            fontFamily: 'var(--font-h1-family)',
            fontSize:   'var(--font-h1-size)',
            fontWeight: 'var(--font-h1-weight)' as any,
            lineHeight: 'var(--font-h1-line-height)',
            color:      t.titleColor,
            whiteSpace: 'nowrap',
          }}>
            {title}
          </span>

          <button
            onClick={onClose}
            title="Close"
            style={{
              width:          32,
              height:         32,
              display:        'flex',
              alignItems:     'center',
              justifyContent: 'center',
              background:     'none',
              border:         'none',
              borderRadius:   4,
              cursor:         'pointer',
              color:          t.titleColor,
              flexShrink:     0,
              padding:        0,
              opacity:        0.7,
            }}
            onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
            onMouseLeave={e => (e.currentTarget.style.opacity = '0.7')}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {/* ── Body ───────────────────────────────────────────────── */}
        {/* The panel is capped at the viewport (maxHeight above) and hugs its
            content otherwise. The body never grows past its content; when the
            content would exceed the cap it scrolls instead of pushing the
            footer off-screen. flushBody children own their own scroll. */}
        <div style={{
          flex:       '0 1 auto',
          minHeight:  0,
          color:      t.textColor,
          fontSize:   'var(--font-caption-size)',
          fontFamily: 'var(--font-caption-family)',
          ...(flushBody
            ? { display: 'flex', overflow: 'hidden' }
            : { overflowY: 'auto' }),
        }}>
          {children}
        </div>

        {/* ── Footer ─────────────────────────────────────────────── */}
        {footer && (
          <div style={{
            display:        'flex',
            alignItems:     'center',
            justifyContent: 'space-between',
            flexShrink:     0,
          }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ── Reusable footer button pair ────────────────────────────────────────────

export function ModalFooter({ onCancel, onConfirm, confirmLabel = 'Apply' }: {
  onCancel:       () => void;
  onConfirm:      () => void;
  confirmLabel?:  string;
}) {
  return (
    <>
      <Button variant="secondary" onClick={onCancel}
        style={{ padding: '0 var(--spacing-16)' }}>
        Cancel
      </Button>
      <Button variant="primary" onClick={onConfirm}
        style={{ padding: '0 var(--spacing-16)' }}>
        {confirmLabel}
      </Button>
    </>
  );
}
