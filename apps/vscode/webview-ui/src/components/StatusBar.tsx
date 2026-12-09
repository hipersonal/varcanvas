// ── StatusBar — UI-Pass-V2 ────────────────────────────────────────────────
// Solid blue bar (--statusbar-bg = #1683ff light / #73b5ff dark), white text.

import { VERSION } from '../version';

const LEVEL_ABBREVS = ['P', 'S', 'C'];
const LEVEL_TITLES  = ['Primitives', 'Semantic', 'Component'];

interface Props {
  id?: string;
  connected: boolean;
  totalTokens: number;
  byLevel: number[];
  fileCount: number;
  /** What the files list is filtering on — a file name, or a count when several are (VAR-78). */
  activeFilesLabel?: string;
}

export function StatusBar({
  id, connected, totalTokens, byLevel, fileCount, activeFilesLabel,
}: Props) {
  return (
    <div id={id} style={{
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 'var(--statusbar-height)',
      background: 'var(--statusbar-bg)',
      padding: '0 12px',
      flexShrink: 0,
      userSelect: 'none',
      gap: 'var(--spacing-16)',
    }}>

      {/* ── Left — connection + active file ─────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <span style={statStyle}>
          {connected
            ? `● Connected${activeFilesLabel ? ` · ${activeFilesLabel}` : ''}`
            : '✕ Not connected'}
        </span>
        {connected && (
          <span style={{ ...statStyle, color: 'var(--statusbar-text-muted)' }}>
            {fileCount} file{fileCount !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* ── Centre — token counts (dynamic per depth level) ─────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {byLevel.map((count, level) => (
          <span key={level} style={{ display: 'contents' }}>
            <span style={mutedStyle} title={LEVEL_TITLES[level] ?? `Level ${level}`}>
              {count} {LEVEL_ABBREVS[level] ?? `L${level}`}
            </span>
            <Dot />
          </span>
        ))}
        <span style={statStyle} title="Total tokens">{totalTokens} tokens</span>
      </div>

      {/* ── Right — version ─────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <span style={mutedStyle}>var(anvas {VERSION}</span>
      </div>

    </div>
  );
}

function Dot() {
  return <span style={{ color: 'var(--statusbar-text-muted)', fontSize: 10 }}>·</span>;
}

const statStyle: React.CSSProperties = {
  fontSize: 11,
  fontFamily: 'Inter, sans-serif',
  color: 'var(--statusbar-text)',
  whiteSpace: 'nowrap',
};

const mutedStyle: React.CSSProperties = {
  fontSize: 11,
  fontFamily: 'Inter, sans-serif',
  color: 'var(--statusbar-text-muted)',
  whiteSpace: 'nowrap',
};
