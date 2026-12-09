// LiveSample.tsx — Storybook-style component samples inside ta-preview-panel.
//
// Renders a small, real UI element (button / card / input / badge) styled
// with a resolved colour from the TARGET project's tokens, so auditing a
// design system shows a working sample, not just a value. There is no
// structured "this token is a button" metadata anywhere in the token graph
// (see tokenParser.ts) — `detectKind` is a heuristic name match, same
// approach as the earlier (unwired) PreviewPanel.tsx it's adapted from.
//
// `kind === 'swatch'` (the fallback when a name matches nothing) is
// deliberately not rendered by callers of `LiveSample` — a lone colour
// swatch would just duplicate the "Resolved color" swatch already shown in
// TokenPreviewPanel, so the section is skipped entirely in that case.

import { deriveForeground } from '../utils/color';

export type SampleKind = 'button' | 'card' | 'input' | 'badge' | 'swatch';

export function detectKind(name: string): SampleKind {
  const t = name.toLowerCase();
  if (/btn|button/.test(t)) return 'button';
  if (/card|panel|tile/.test(t)) return 'card';
  if (/input|field|form|text-?area/.test(t)) return 'input';
  if (/badge|tag|chip|pill/.test(t)) return 'badge';
  return 'swatch';
}

export interface ColorRoles {
  bg?: string;
  fg?: string;
  border?: string;
}

/** Find the first named+resolved-colour entry whose name contains any of the
 *  keywords. Used to pick bg/fg/border roles out of a collection's members. */
function pick(entries: { name: string; color?: string }[], ...keywords: string[]): string | undefined {
  for (const kw of keywords) {
    const found = entries.find(e => e.name.toLowerCase().includes(kw));
    if (found?.color) return found.color;
  }
  return undefined;
}

/** Derive bg/fg/border roles by scanning a collection's members — mirrors the
 *  single-token case, which has no siblings and just uses its own colour. */
export function pickRoles(entries: { name: string; color?: string }[]): ColorRoles {
  return {
    bg:     pick(entries, 'bg', 'background', 'primary', 'fill', 'surface'),
    fg:     pick(entries, 'text', 'color', 'fg', 'label', 'foreground'),
    border: pick(entries, 'border'),
  };
}

function ButtonPreview({ bg, fg, border }: ColorRoles) {
  const resolvedBg = bg ?? '#005ccc';
  return (
    <button style={{
      width:         '100%',
      padding:       'var(--spacing-8) var(--spacing-16)',
      background:    resolvedBg,
      color:         fg ?? deriveForeground(resolvedBg),
      border:        border ? `1px solid ${border}` : 'none',
      borderRadius:  4,
      fontSize:      13,
      fontWeight:    600,
      fontFamily:    'Inter, sans-serif',
      cursor:        'default',
      letterSpacing: '0.01em',
    }}>
      Preview Button
    </button>
  );
}

function CardPreview({ bg, fg, border }: ColorRoles) {
  const text = fg ?? '#8a8f98';
  return (
    <div style={{
      width:         '100%',
      padding:       '10px 12px',
      background:    bg ?? '#ffffff',
      border:        `1px solid ${border ?? 'var(--outline-default)'}`,
      borderRadius:  6,
      display:       'flex',
      flexDirection: 'column',
      gap:           6,
    }}>
      <div style={{ width: '65%', height: 8, borderRadius: 3, background: text }} />
      <div style={{ width: '45%', height: 8, borderRadius: 3, background: `${text}88` }} />
    </div>
  );
}

function InputPreview({ bg, fg, border }: ColorRoles) {
  return (
    <div style={{
      width:        '100%',
      height:       34,
      background:   bg ?? '#ffffff',
      border:       `1px solid ${border ?? '#ccc'}`,
      borderRadius: 4,
      display:      'flex',
      alignItems:   'center',
      padding:      '0 10px',
    }}>
      <span style={{ fontSize: 12, color: fg ?? '#aaa', fontFamily: 'Inter, sans-serif' }}>
        Placeholder…
      </span>
    </div>
  );
}

function BadgePreview({ bg, fg }: ColorRoles) {
  const resolvedBg = bg ?? '#e0f0ff';
  return (
    <span style={{
      display:     'inline-flex',
      alignItems:  'center',
      padding:     'var(--spacing-3) 10px',
      background:  resolvedBg,
      color:       fg ?? deriveForeground(resolvedBg),
      borderRadius: 99,
      fontSize:    11,
      fontWeight:  600,
      fontFamily:  'Inter, sans-serif',
    }}>
      Badge
    </span>
  );
}

export function LiveSample({ kind, bg, fg, border }: ColorRoles & { kind: SampleKind }) {
  switch (kind) {
    case 'button': return <ButtonPreview bg={bg} fg={fg} border={border} />;
    case 'card':   return <CardPreview   bg={bg} fg={fg} border={border} />;
    case 'input':  return <InputPreview  bg={bg} fg={fg} border={border} />;
    case 'badge':  return <BadgePreview  bg={bg} fg={fg} border={border} />;
    case 'swatch': return null;
  }
}
