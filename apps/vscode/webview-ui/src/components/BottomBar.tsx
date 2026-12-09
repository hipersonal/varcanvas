import { Undo2, Redo2 } from 'lucide-react';
import { Button } from './Button';

// ── BottomBar — UI-Pass-V2 ────────────────────────────────────────────────
// Right-aligned action bar: [Undo | Redo] | [Save]

interface Props {
  id?: string;
  onUndo?: () => void;
  onRedo?: () => void;
  onSave?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}

export function BottomBar({
  id,
  onUndo,
  onRedo,
  onSave,
  canUndo = false,
  canRedo = false,
}: Props) {
  return (
    <div id={id} style={{
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      height: 44,
      background: 'var(--bottombar-bg)',
      borderTop: '1px solid var(--outline-default)',
      padding: '0 12px',
      flexShrink: 0,
      gap: 'var(--space2-4)',
      userSelect: 'none',
    }}>

      {/* ── Undo ──────────────────────────────────────────────────── */}
      <IconBtn title="Undo" onClick={onUndo} disabled={!canUndo}>
        <Undo2 size={18} strokeWidth={1.5} />
      </IconBtn>

      {/* ── Redo ──────────────────────────────────────────────────── */}
      <IconBtn title="Redo" onClick={onRedo} disabled={!canRedo}>
        <Redo2 size={18} strokeWidth={1.5} />
      </IconBtn>

      {/* ── Divider ───────────────────────────────────────────────── */}
      <div style={{
        width: 1,
        height: 20,
        background: 'var(--bottombar-border)',
        margin: '0 6px',
        flexShrink: 0,
      }} />

      {/* ── Save ──────────────────────────────────────────────────── */}
      <Button
        variant="primary"
        title="Save all modified CSS files"
        onClick={onSave}
        style={{ minWidth: 64 }}
      >
        Save
      </Button>

    </div>
  );
}

// ── Icon button ───────────────────────────────────────────────────────────

interface IconBtnProps {
  children: React.ReactNode;
  title?: string;
  onClick?: () => void;
  disabled?: boolean;
}

function IconBtn({ children, title, onClick, disabled = false }: IconBtnProps) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 32,
        height: 32,
        padding: 0,
        borderRadius: 4,
        border: `1px solid ${disabled ? 'transparent' : 'var(--bottombar-border)'}`,
        background: 'transparent',
        color: disabled ? 'var(--text-secondary)' : 'var(--text-primary)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        flexShrink: 0,
        transition: 'opacity 0.1s, border-color 0.1s',
      }}
    >
      {children}
    </button>
  );
}
