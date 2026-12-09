// ── ColourPicker — shared by the colour modals ─────────────────────────────
//
// The saturation/value square, hue bar and numeric inputs the "Generate Shades
// Set" modal is built around, plus the tokens and small pieces both colour
// modals draw with. Lives here so the single-colour editor reuses the picker
// instead of copying it. Colour maths stays in utils/color.ts.

import { useEffect, useRef, useState } from 'react';
import {
  hslToHex, isValidColor, toHex, hexToSquarePos, type RampStep,
} from '../utils/color';
import { rampCopy } from '../utils/rampCopy';

// ── Design tokens ───────────────────────────────────────────────────────────
//
// Bound to the project's existing semantic tokens (tokens.css = source of
// truth). Semantic vars are theme-aware, so the modal adapts to dark mode for
// free — primitives (--shade-*) would not. Figma's own token names
// (action-primary, surface-active, …) are mapped to their project equivalents.

export const C = {
  accent:      'var(--seed-primary)',         // action-primary
  onAccent:    'var(--btn-primary-label)',    // text/icons on an accent fill
  accentFill:  'var(--btn-primary-bg)',       // accent as a FILL under onAccent — theme-invariant pair
  colSurface:  'var(--surface-workspace)',    // surface-active — inputs + left column
  panel:       'var(--surface-row-header)',   // surface-default — sunken right column + picker
  inputBorder: 'var(--outline-subdued)',
  cardOutline: 'var(--outline-default)',
  track:       'var(--outline-subdued)',      // slider track + "N steps" badge
  label:       'var(--text-secondary)',       // field + section labels
  stepText:    'var(--text-primary)',         // step numbers
  thumb:       'var(--surface-card)',         // slider knobs
  seedBg:      'var(--surface-workspace)',    // seed preview row (pops against panel)
  seedTint:    'var(--surface-node-active)',  // SEED badge background (brand tint)
  seedEdge:    'var(--outline-selected)',     // seed row / selected accent border
  swatchEdge:  'var(--outline-subdued)',
  danger:      'var(--seed-danger)',          // lossy-regeneration warning
} as const;

export const MONO = "'JetBrains Mono', monospace";
export const SANS = 'Inter, sans-serif';

// ── Drag helper: maps pointer position within an element to normalised x/y ──

export function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  /** `target` measures against another element than `ref`, for a handle that drags within its parent. */
  const begin = (e: React.PointerEvent, target?: HTMLElement | null) => {
    const el = target ?? ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const emit = (cx: number, cy: number) => {
      const x = Math.min(1, Math.max(0, (cx - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (cy - rect.top) / rect.height));
      onMoveRef.current(x, y);
    };
    emit(e.clientX, e.clientY);
    const move = (ev: PointerEvent) => emit(ev.clientX, ev.clientY);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return { ref, begin };
}

// ── Field label ─────────────────────────────────────────────────────────────

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ fontFamily: SANS, fontSize: 12, color: C.label, lineHeight: '18px' }}>
      {children}
    </span>
  );
}

// ── Numeric input cell (HEX / H / S / L) ────────────────────────────────────

export function NumCell({ label, value, onCommit, mono }: {
  label: string; value: string; onCommit: (v: string) => void; mono?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <span style={{ fontFamily: SANS, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: C.label, lineHeight: '15px' }}>
        {label}
      </span>
      <input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => onCommit(draft)}
        onKeyDown={e => { if (e.key === 'Enter') { onCommit(draft); (e.target as HTMLInputElement).blur(); } }}
        style={{
          width: '100%', boxSizing: 'border-box', padding: '5px 7px',
          fontFamily: mono ? MONO : SANS, fontSize: 11, fontWeight: 500,
          color: C.stepText, background: C.colSurface,
          border: `1px solid ${C.inputBorder}`, borderRadius: 4, outline: 'none',
        }}
      />
    </div>
  );
}

// ── Colour picker (SV square w/ plotted ramp samples + hue bar) ─────────────

export function ColorPicker({ seed, hsl, ramp, onChange, onEndDrag, readOnly = false }: {
  seed: string;
  hsl:  { h: number; s: number; l: number };
  /** Plotted over the square as a polyline (the shade generator's samples). Omit for a single colour. */
  ramp?: RampStep[];
  onChange: (hex: string) => void;
  /**
   * Makes the ramp's lightest and darkest samples draggable: called with the end and the
   * pointer's place on the square. The seed's own sample is never an end.
   */
  onEndDrag?: (end: 'light' | 'dark', at: { x: number; y: number }) => void;
  /** Shows the colour and its ramp without letting either be changed — a seed read from a token. */
  readOnly?: boolean;
}) {
  // SV square: x = HSV saturation, y = HSV value (1 at top). Pick → HSL hex.
  const square = useDrag((x, y) => {
    // Convert HSV(h, x, 1-y) → hex via an intermediate; reuse hsl hue.
    const hex = hsvToHex(hsl.h, x, 1 - y);
    onChange(hex);
  });
  const hue = useDrag((_x, y) => {
    onChange(hslToHex(Math.round(y * 360), hsl.s, hsl.l));
  });

  const lightEnd = useDrag((x, y) => onEndDrag?.('light', { x, y }));
  const darkEnd  = useDrag((x, y) => onEndDrag?.('dark',  { x, y }));

  const hueColor = hslToHex(hsl.h, 100, 50);
  const seedPos  = hexToSquarePos(seed) ?? { x: 1, y: 0 };

  // Plotted ramp sample positions (skip ones that fail to parse).
  const pts = (ramp ?? [])
    .map(r => ({ ...r, pos: hexToSquarePos(r.hex) }))
    .filter((r): r is typeof r & { pos: { x: number; y: number } } => r.pos !== null);

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 16,
      background: C.panel, border: `1px solid ${C.inputBorder}`,
      borderRadius: 8, padding: 13,
    }}>
      <div style={{ display: 'flex', gap: 16, alignItems: 'stretch', height: 240 }}>
        {/* SV square */}
        <div
          ref={square.ref}
          onPointerDown={readOnly ? undefined : square.begin}
          style={{
            position: 'relative', flex: 1, minWidth: 0, borderRadius: 6,
            border: `1px solid ${C.cardOutline}`, overflow: 'hidden', cursor: readOnly ? 'default' : 'crosshair',
            backgroundImage:
              `linear-gradient(to top, #000, transparent), ` +
              `linear-gradient(to right, #fff, transparent)`,
            backgroundColor: hueColor,
          }}
        >
          {/* Plotted ramp polyline + dots */}
          {/* `points` takes numbers, not percentages, so the line is drawn in a 100×100 box stretched to the
              square, its stroke kept 1px; the circles use percentages, which `cx` and `cy` do take. */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <polyline
              data-testid="ramp-line"
              points={pts.map(p => `${p.pos.x * 100},${p.pos.y * 100}`).join(' ')}
              fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth={1} vectorEffect="non-scaling-stroke"
            />
          </svg>
          <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}>
            {pts.map(p => (
              <circle
                key={p.step}
                cx={`${p.pos.x * 100}%`} cy={`${p.pos.y * 100}%`}
                r={p.isSeed ? 6 : 4}
                fill="none"
                stroke={p.isSeed ? '#fff' : 'rgba(255,255,255,0.85)'}
                strokeWidth={p.isSeed ? 2.5 : 1.5}
              />
            ))}
          </svg>
          {/* Drag handles on the ramp's ends: a transparent hit area over the lightest and darkest samples. */}
          {!readOnly && onEndDrag && pts.length > 1 && ([['light', pts[0], lightEnd], ['dark', pts[pts.length - 1], darkEnd]] as const)
            .filter(([, p]) => !p.isSeed)
            .map(([end, p, drag]) => (
              <div
                key={end}
                data-testid={`ramp-end-${end}`}
                role="presentation"
                aria-label={end === 'light' ? rampCopy.dragLightEnd : rampCopy.dragDarkEnd}
                title={end === 'light' ? rampCopy.dragLightEnd : rampCopy.dragDarkEnd}
                onPointerDown={e => { e.stopPropagation(); drag.begin(e, square.ref.current); }}
                style={{
                  position: 'absolute', width: 20, height: 20, borderRadius: 9999, cursor: 'grab',
                  left: `calc(${p.pos.x * 100}% - 10px)`, top: `calc(${p.pos.y * 100}% - 10px)`,
                }}
              />
            ))}
          {/* Seed crosshair (filled) */}
          <div style={{
            position: 'absolute',
            left: `calc(${seedPos.x * 100}% - 5px)`, top: `calc(${seedPos.y * 100}% - 5px)`,
            width: 10, height: 10, borderRadius: 9999,
            border: '2px solid #fff', boxShadow: '0 0 2px rgba(0,0,0,0.5)', pointerEvents: 'none',
          }} />
        </div>

        {/* Hue bar */}
        <div
          ref={hue.ref}
          onPointerDown={readOnly ? undefined : hue.begin}
          style={{
            position: 'relative', width: 24, borderRadius: 9999,
            border: `1px solid ${C.inputBorder}`, cursor: readOnly ? 'default' : 'pointer',
            backgroundImage:
              'linear-gradient(180deg, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)',
          }}
        >
          <div style={{
            position: 'absolute', left: -2, right: -2,
            top: `calc(${(hsl.h / 360) * 100}% - 3px)`, height: 6, borderRadius: 9999,
            background: C.thumb, border: `1px solid ${C.cardOutline}`,
            boxShadow: '0 1px 2px rgba(0,0,0,0.3)', pointerEvents: 'none',
          }} />
        </div>
      </div>

      {/* Preview swatch + numeric inputs */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
        <div style={{
          width: 40, height: 40, borderRadius: 4, flexShrink: 0,
          background: isValidColor(seed) ? seed : 'transparent',
          border: `1px solid ${C.inputBorder}`,
          boxShadow: 'inset 0px 2px 4px 1px rgba(0,0,0,0.05)',
        }} />
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8, pointerEvents: readOnly ? 'none' : 'auto' }}>
          <NumCell label="HEX" mono value={seed.replace(/^#/, '')} onCommit={v => {
            const h = toHex(v.startsWith('#') ? v : `#${v}`);
            if (h) onChange(h);
          }} />
          <NumCell label="H" value={String(hsl.h)} onCommit={v => onChange(hslToHex(clampNum(v, 0, 360), hsl.s, hsl.l))} />
          <NumCell label="S" value={String(hsl.s)} onCommit={v => onChange(hslToHex(hsl.h, clampNum(v, 0, 100), hsl.l))} />
          <NumCell label="L" value={String(hsl.l)} onCommit={v => onChange(hslToHex(hsl.h, hsl.s, clampNum(v, 0, 100)))} />
        </div>
      </div>
    </div>
  );
}

// ── Section heading (uppercase) ──────────────────────────────────────────────

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.1px', color: C.label, lineHeight: '16px' }}>
      {children}
    </span>
  );
}

// ── Local helpers ────────────────────────────────────────────────────────────

export function clampNum(v: string, min: number, max: number): number {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

// HSV → hex, routed through HSL so we keep a single conversion path.
export function hsvToHex(h: number, s: number, v: number): string {
  // HSV → HSL conversion (h unchanged).
  const l = v * (1 - s / 2);
  const sl = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
  return hslToHex(Math.round(h), Math.round(sl * 100), Math.round(l * 100));
}
