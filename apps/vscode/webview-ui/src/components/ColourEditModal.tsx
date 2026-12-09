// ── ColourEditModal — "Edit Color" for one colour token ────────────────────
//
// The single-token sibling of ColourRampModal: the same two-column layout and
// the same picker (ColourPicker.tsx), configuring one colour on the left and
// previewing it on the right. Colour maths is culori, via utils/color.ts.
//
// An edit keeps the notation the token was written in — a hex stays hex, an
// `oklch()` stays `oklch()` — unless the user picks another with the Format
// control. Opacity is never flattened: it rides along from the original value.

import { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { SegmentedControl } from './ColourRampModal';
import { C, MONO, SANS, ColorPicker, FieldLabel, SectionLabel } from './ColourPicker';
import {
  CHECKER, COLOUR_FORMATS, colourAlpha, colourFormatOf, describeColour, explicitAlpha,
  formatColour, hexToHsl, isValidColor, toHex, type ColourFormat,
} from '../utils/color';

/** The token being edited: its name, and its colour as written. */
export interface ColourEditTarget {
  name:  string;
  value: string;
}

interface Props {
  open:     boolean;
  onClose:  () => void;
  theme?:   'light' | 'dark';
  token?:   ColourEditTarget;
  /** Fired on Apply with the new value, already in the chosen notation. */
  onApply?: (name: string, value: string) => void;
}

const FORMAT_LABEL: Record<ColourFormat, string> = { hex: 'HEX', rgb: 'RGB', hsl: 'HSL', oklch: 'OKLCH' };

/** A colour over the checkerboard, so any opacity shows. */
function Swatch({ colour, height, radius = 4 }: { colour: string; height: number; radius?: number }) {
  return (
    <div style={{
      ...CHECKER, width: '100%', height, borderRadius: radius, overflow: 'hidden',
      border: `1px solid ${C.swatchEdge}`, boxSizing: 'border-box',
    }}>
      <div style={{ width: '100%', height: '100%', background: colour }} />
    </div>
  );
}

/** One notation of the new colour. The one that will be written is marked. */
function FormatRow({ label, value, chosen }: { label: string; value: string; chosen: boolean }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      padding: chosen ? 8 : 9, borderRadius: 8, minWidth: 0,
      background: chosen ? C.seedBg : 'transparent',
      border: chosen ? `1px solid ${C.seedEdge}` : '1px solid transparent',
      boxShadow: chosen ? '0px 1px 1px rgba(0,0,0,0.05)' : 'none',
    }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <span style={{ fontFamily: SANS, fontSize: 12, fontWeight: chosen ? 700 : 500, color: chosen ? C.accent : C.stepText, width: 44 }}>
          {label}
        </span>
        {chosen && (
          <span style={{
            fontFamily: SANS, fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '-0.5px', color: C.accent, background: C.seedTint,
            borderRadius: 4, padding: '0 4px', lineHeight: '15px',
          }}>Writes</span>
        )}
      </span>
      <span style={{
        fontFamily: MONO, fontSize: 11, fontWeight: chosen ? 700 : 400, color: chosen ? C.accent : C.label,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0,
      }} title={value}>{value}</span>
    </div>
  );
}

export function ColourEditModal({ open, onClose, theme = 'light', token, onApply }: Props) {
  const original = token?.value ?? '';
  const [colour, setColour] = useState(original);
  const [format, setFormat] = useState<ColourFormat>(colourFormatOf(original));
  const [alpha,  setAlpha]  = useState(colourAlpha(original));

  // Each opening starts from the token as it stands, not from the last session.
  useEffect(() => {
    if (!open) { return; }
    setColour(original);
    setFormat(colourFormatOf(original));
    setAlpha(colourAlpha(original));
  }, [open, original, token?.name]);

  const valid = isValidColor(colour);
  const solid = useMemo(() => toHex(colour) ?? '', [colour]);
  const hsl   = useMemo(() => hexToHsl(colour) ?? { h: 0, s: 0, l: 0 }, [colour]);

  // Typing a colour that states its own opacity (#rrggbbaa) takes it; picking
  // one with the picker leaves the opacity alone.
  const typed = (text: string) => {
    setColour(text);
    const a = explicitAlpha(text);
    if (a !== undefined) { setAlpha(a); }
  };

  const output  = valid ? formatColour(colour, format, alpha, original) : '';
  const readout = useMemo(() => (output ? describeColour(output) : null), [output]);
  const changed = valid && output.toLowerCase() !== original.trim().toLowerCase();

  return (
    <Modal
      title="Edit Color"
      open={open}
      onClose={onClose}
      theme={theme}
      width={900}
      flushBody
      footer={
        <>
          <span style={{
            fontFamily: SANS, fontSize: 12, lineHeight: '18px', color: C.label,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0,
          }}>
            {alpha < 1 ? `Opacity ${Math.round(alpha * 100)}% is kept.` : ''}
          </span>
          <div style={{ display: 'flex', gap: 'var(--modal-padding)', flexShrink: 0 }}>
            <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!changed}
              onClick={() => { if (token) { onApply?.(token.name, output); } onClose(); }}
              style={{ padding: '0 var(--spacing-21)' }}>
              Apply
            </Button>
          </div>
        </>
      }
    >
      <div style={{ display: 'flex', width: '100%', minHeight: 0, borderTop: `1px solid ${C.inputBorder}`, flex: 1 }}>
        {/* ── Left: configuration ─────────────────────────────────── */}
        <div style={{
          flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16,
          padding: 24, background: C.colSurface, borderRight: `1px solid ${C.inputBorder}`,
          overflow: 'auto',
        }}>
          <SectionLabel>Colour</SectionLabel>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <FieldLabel>Token</FieldLabel>
            <input
              value={token?.name ?? ''}
              readOnly
              title="Rename the token from its card"
              style={{
                width: '100%', boxSizing: 'border-box', padding: '10px 13px 11px',
                fontFamily: MONO, fontSize: 13, color: C.label,
                background: C.colSurface, border: `1px solid ${C.inputBorder}`,
                borderRadius: 8, outline: 'none', cursor: 'not-allowed',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <FieldLabel>Colour</FieldLabel>
            <div style={{ position: 'relative', width: '100%' }}>
              <div style={{
                position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                width: 16, height: 16, borderRadius: 9999, flexShrink: 0,
                background: valid ? colour : 'transparent',
                border: `1px solid ${C.inputBorder}`, boxShadow: '0px 1px 2px rgba(0,0,0,0.05)',
              }} />
              <input
                value={colour}
                onChange={e => typed(e.target.value)}
                spellCheck={false}
                aria-label="Colour"
                aria-invalid={!valid}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '9px 13px 9px 41px',
                  fontFamily: MONO, fontSize: 13, color: valid ? C.accent : C.danger,
                  background: C.colSurface, border: `1px solid ${valid ? C.inputBorder : C.danger}`,
                  borderRadius: 8, outline: 'none',
                }}
              />
            </div>
            <ColorPicker seed={solid || '#000000'} hsl={hsl} onChange={setColour} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Write as</FieldLabel>
            <SegmentedControl
              options={COLOUR_FORMATS} value={format} onChange={setFormat}
              format={f => FORMAT_LABEL[f]}
            />
          </div>
        </div>

        {/* ── Right: preview ──────────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, padding: 24, background: C.panel, overflow: 'hidden' }}>
          <SectionLabel>Preview</SectionLabel>

          {/* Current above, new below — one block, so the change reads as a step. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 11, color: C.label }}>
              <span>Current</span>
              <span style={{ fontFamily: MONO }}>{original}</span>
            </div>
            <Swatch colour={isValidColor(original) ? original : 'transparent'} height={72} radius={8} />
            <Swatch colour={valid ? colour : 'transparent'} height={72} radius={8} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: SANS, fontSize: 11, color: C.label }}>
              <span>New</span>
              <span style={{ fontFamily: MONO }}>{valid ? output : '—'}</span>
            </div>
          </div>

          <SectionLabel>Notations</SectionLabel>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 0, overflow: 'auto' }}>
            {readout
              ? COLOUR_FORMATS.map(f => (
                  <FormatRow key={f} label={FORMAT_LABEL[f]} value={readout[f]} chosen={f === format} />
                ))
              : <span style={{ fontFamily: SANS, fontSize: 12, color: C.danger }}>Not a colour culori can read.</span>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
