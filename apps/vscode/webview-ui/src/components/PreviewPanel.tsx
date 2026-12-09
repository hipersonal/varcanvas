import { useState } from 'react';
import type { TokenData } from './RowGroup';

interface Props {
  id?: string;
  groupTitle: string;
  tokens: TokenData[];
}

// ── Component type detection ───────────────────────────────────────────────

type ComponentKind = 'button' | 'card' | 'input' | 'badge' | 'swatch';

function detectKind(title: string): ComponentKind {
  const t = title.toLowerCase();
  if (/btn|button/.test(t))               return 'button';
  if (/card|panel|tile/.test(t))          return 'card';
  if (/input|field|form|text-?area/.test(t)) return 'input';
  if (/badge|tag|chip|pill/.test(t))      return 'badge';
  return 'swatch';
}

// ── Token → CSS value helpers ──────────────────────────────────────────────

/** Find the first token whose name contains any of the keywords and return its resolved color. */
function pick(tokens: TokenData[], ...keywords: string[]): string | undefined {
  for (const kw of keywords) {
    const t = tokens.find(t => t.name.toLowerCase().includes(kw));
    if (t?.sampleColor) { return t.sampleColor; }
  }
  return undefined;
}

// ── Sub-previews ───────────────────────────────────────────────────────────

function ButtonPreview({ tokens }: { tokens: TokenData[] }) {
  const bg   = pick(tokens, 'bg', 'background', 'primary', 'fill') ?? '#005ccc';
  const fg   = pick(tokens, 'text', 'color', 'fg', 'label', 'foreground') ?? '#ffffff';
  const bd   = pick(tokens, 'border');

  return (
    <button style={{
      width: '100%',
      padding: 'var(--spacing-8) var(--spacing-16)',
      background: bg,
      color: fg,
      border: bd ? `1px solid ${bd}` : 'none',
      borderRadius: 4,
      fontSize: 13,
      fontWeight: 600,
      fontFamily: 'Inter, sans-serif',
      cursor: 'default',
      letterSpacing: '0.01em',
    }}>
      Preview Button
    </button>
  );
}

function CardPreview({ tokens }: { tokens: TokenData[] }) {
  const bg     = pick(tokens, 'bg', 'background', 'surface', 'fill') ?? '#ffffff';
  const border = pick(tokens, 'border') ?? 'var(--outline-default)';
  const text   = pick(tokens, 'text', 'color', 'fg', 'title');

  return (
    <div style={{
      width: '100%',
      padding: '10px 12px',
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 6,
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
    }}>
      {/* Simulated text lines */}
      <div style={{ width: '65%', height: 8, borderRadius: 3, background: text ?? '#ccc' }} />
      <div style={{ width: '45%', height: 8, borderRadius: 3, background: text ? `${text}88` : '#e0e0e0' }} />
    </div>
  );
}

function InputPreview({ tokens }: { tokens: TokenData[] }) {
  const bg     = pick(tokens, 'bg', 'background', 'surface', 'fill') ?? '#ffffff';
  const border = pick(tokens, 'border') ?? '#ccc';
  const text   = pick(tokens, 'text', 'color', 'fg', 'placeholder');

  return (
    <div style={{
      width: '100%',
      height: 34,
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 4,
      display: 'flex',
      alignItems: 'center',
      padding: '0 10px',
    }}>
      <span style={{ fontSize: 12, color: text ?? '#aaa', fontFamily: 'Inter, sans-serif' }}>
        Placeholder…
      </span>
    </div>
  );
}

function BadgePreview({ tokens }: { tokens: TokenData[] }) {
  const bg = pick(tokens, 'bg', 'background', 'fill', 'primary') ?? '#e0f0ff';
  const fg = pick(tokens, 'text', 'color', 'fg', 'label') ?? '#005ccc';

  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: 'var(--spacing-3) 10px',
      background: bg,
      color: fg,
      borderRadius: 99,
      fontSize: 11,
      fontWeight: 600,
      fontFamily: 'Inter, sans-serif',
    }}>
      Badge
    </span>
  );
}

function SwatchPreview({ tokens }: { tokens: TokenData[] }) {
  const colorTokens = tokens.filter(t => t.sampleColor);
  if (colorTokens.length === 0) { return null; }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {colorTokens.map((t, i) => (
        <div
          key={i}
          title={`${t.name}: ${t.sampleColor}`}
          style={{
            width: 24,
            height: 24,
            borderRadius: 4,
            background: t.sampleColor,
            border: '1px solid var(--outline-default)',
            flexShrink: 0,
          }}
        />
      ))}
    </div>
  );
}

// ── PreviewPanel ───────────────────────────────────────────────────────────

export function PreviewPanel({ id, groupTitle, tokens }: Props) {
  const [open, setOpen] = useState(true);
  const kind = detectKind(groupTitle);

  return (
    <div id={id} style={{
      borderTop: '1px solid var(--outline-default)',
      background: 'var(--surface-workspace)',
    }}>

      {/* ── Header row ─────────────────────────────────────────── */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          height: 28,
          padding: '0 12px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        <span style={{
          fontSize: 10,
          fontWeight: 700,
          color: '#999',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
        }}>
          Preview
        </span>
        <span style={{ fontSize: 10, color: '#bbb' }}>{open ? '▲' : '▼'}</span>
      </button>

      {/* ── Preview content ─────────────────────────────────────── */}
      {open && (
        <div style={{ padding: 'var(--space2-4) 12px 12px' }}>
          {kind === 'button' && <ButtonPreview tokens={tokens} />}
          {kind === 'card'   && <CardPreview   tokens={tokens} />}
          {kind === 'input'  && <InputPreview  tokens={tokens} />}
          {kind === 'badge'  && <BadgePreview  tokens={tokens} />}
          {kind === 'swatch' && <SwatchPreview tokens={tokens} />}
        </div>
      )}
    </div>
  );
}
