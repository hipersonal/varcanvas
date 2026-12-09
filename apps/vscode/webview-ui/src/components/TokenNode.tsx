// ── TokenNode — UI-Pass-V2 ──────────────────────────────────────────────────
// Card-style token row. Connectors are absolutely positioned at ±5px from the
// card edges so they protrude into the column padding area (12px).
//
// Level rendering:
//   0 = Primitive  → value shows raw hex / number
//   1 = Semantic   → value shows "→ refName" in primary blue
//   2 = Component  → value shows "→ refName" in purple accent

import { CHECKER } from '../utils/color';

export const NODE_ROW_HEIGHT = 52; // px — card height including border

interface Props {
  id?: string;
  name?: string;
  value?: string;
  sampleColor?: string;      // resolved hex color (used for the swatch)
  refName?: string;          // first direct var() reference, without "--"
  level?: 0 | 1 | 2;
  active?: boolean;          // card is highlighted (selected)
  connectorOutActive?: boolean;
}

const REF_COLORS: Record<0 | 1 | 2, string> = {
  0: 'var(--text-secondary)',
  1: 'var(--seed-primary)',
  2: '#7c3aed',   // purple for component level
};

export function TokenNode({
  id,
  name = 'token-name',
  value = '',
  sampleColor,
  refName,
  level = 0,
  active = false,
  connectorOutActive = false,
}: Props) {
  const displayName = name.replace(/^--/, '');
  const isReference = level > 0 && !!refName;
  const refColor    = REF_COLORS[level];
  const showLeading = level > 0; // leading connector hidden on Primitives (level 0)

  return (
    <div
      id={id}
      style={{
        position: 'relative',    // anchor for absolute connectors
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
        minHeight: NODE_ROW_HEIGHT,
        padding: '9px 12px',
        gap: 10,
        background: active ? 'var(--surface-node-active)' : 'var(--surface-card)',
        border: '1px solid var(--outline-default)',
        borderRadius: 4,
        boxSizing: 'border-box',
        boxShadow: '0px 1px 1px rgba(0,0,0,0.05)',
        cursor: 'default',
        transition: 'background 0.1s',
      }}
    >

      {/* ── Leading connector (hidden on Primitives) ─────────────── */}
      <div style={{
        position: 'absolute',
        left: -5,
        top: '50%',
        transform: 'translateY(-50%)',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: 'var(--surface-card)',
        border: '1.5px solid var(--outline-default)',
        visibility: showLeading ? 'visible' : 'hidden',
        zIndex: 1,
      }} />

      {/* ── Color swatch ────────────────────────────────────────────── */}
      <div style={{
        width: 24,
        height: 24,
        borderRadius: '50%',
        flexShrink: 0,
        overflow: 'hidden',
        ...(sampleColor ? CHECKER : {}),
        border: sampleColor ? 'none' : '1.5px solid var(--outline-default)',
        boxShadow: sampleColor ? `0 0 0 1px ${sampleColor}33` : 'none',
      }}>
        {sampleColor && <div style={{ width: '100%', height: '100%', background: sampleColor }} />}
      </div>

      {/* ── Name + value ────────────────────────────────────────────── */}
      <div style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 2,
      }}>
        {/* Token name */}
        <div style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 13,
          fontWeight: 500,
          color: 'var(--text-primary)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          lineHeight: 1.3,
        }}>
          {displayName}
        </div>

        {/* Value / reference */}
        <div style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 10,
          fontWeight: 400,
          color: isReference ? refColor : 'var(--text-secondary)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          lineHeight: 1.3,
        }}>
          {isReference ? `→ ${refName}` : value}
        </div>
      </div>

      {/* ── Trailing connector ───────────────────────────────────────── */}
      <div style={{
        position: 'absolute',
        right: -5,
        top: '50%',
        transform: 'translateY(-50%)',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: connectorOutActive ? 'var(--seed-primary)' : 'var(--surface-card)',
        border: `1.5px solid ${connectorOutActive ? 'var(--seed-primary)' : 'var(--outline-default)'}`,
        transition: 'background 0.1s, border-color 0.1s',
        zIndex: 1,
      }} />

    </div>
  );
}
