import { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { AutocompleteInput } from './AutocompleteInput';
import { C, FieldLabel, MONO, SANS } from './ColourPicker';
import { SegmentedControl, TrackSlider } from './ColourRampModal';
import { CHECKER, hexOfRgba, rgbaOf } from '../utils/color';
import { colorModifierCopy as copy, type ModifierChange } from '../utils/colorModifierCopy';
import type { Suggestion } from '../utils/valueSuggestions';
import {
  MODIFIER_CHANNELS, alphaPercent, applyColorModifier, channelShift, formatColorModifier, modifierPartProblem,
  type ColorModifier, type ModifierChannel,
} from '../../../src/lib/colorModifier';

// "New Colour Modifier": a colour made from another one, with its opacity or its red, green
// and blue changed. It is written as relative colour syntax, `rgb(from var(--brand) r g b / 40%)`,
// so it follows its source live. The card it creates has a connector on the colour and on each
// channel, so what is picked here is only a start. Sibling of CssFunctionModal.

interface Props {
  open: boolean;
  onClose: () => void;
  theme?: 'light' | 'dark';
  /** Names already taken, so a clash is caught here and not after the write. */
  taken: ReadonlySet<string>;
  /** What the colour field starts as: the token it was asked from, or a colour token of the project. */
  initialSource?: string;
  /** The colour tokens and keywords the colour field completes to. */
  suggestions: Suggestion[];
  /** The colour a CSS value stands for (a literal, or a var() followed through the tokens), or undefined. */
  resolve: (value: string) => string | undefined;
  onCreate: (token: { name: string; value: string }) => void;
}

const OFFSET = 255;
const ZERO = { r: 0, g: 0, b: 0 } satisfies Record<ModifierChannel, number>;
const FALLBACK_SOURCE = '#3B82F6';

/** `brand subtle` → `--brand-subtle`. */
const nameOf = (raw: string) => {
  const bare = raw.replace(/^--/, '').trim().replace(/\s+/g, '-');
  return bare ? `--${bare}` : '';
};

const clampTo = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

export function ColorModifierModal({ open, onClose, theme = 'light', taken, initialSource, suggestions, resolve, onCreate }: Props) {
  const [source, setSource] = useState(initialSource ?? FALLBACK_SOURCE);
  const [change, setChange] = useState<ModifierChange>('alpha');
  const [opacity, setOpacity] = useState(50);
  const [offsets, setOffsets] = useState<Record<ModifierChannel, number>>(ZERO);
  const [raw, setRaw] = useState('');
  useEffect(() => {
    if (!open) { return; }
    setSource(initialSource ?? FALLBACK_SOURCE); setChange('alpha'); setOpacity(50); setOffsets(ZERO); setRaw('');
  }, [open, initialSource]);

  const modifier: ColorModifier = useMemo(() => ({
    from: source.trim(),
    r: change === 'rgb' ? channelShift('r', offsets.r) : 'r',
    g: change === 'rgb' ? channelShift('g', offsets.g) : 'g',
    b: change === 'rgb' ? channelShift('b', offsets.b) : 'b',
    ...(change === 'alpha' ? { alpha: alphaPercent(opacity) } : {}),
  }), [source, change, opacity, offsets]);

  const value = formatColorModifier(modifier);
  const before = resolve(source.trim());
  const beforeRgba = before ? rgbaOf(before) : undefined;
  const afterRgba = beforeRgba ? applyColorModifier(modifier, beforeRgba) : undefined;
  const beforeHex = beforeRgba ? hexOfRgba(beforeRgba) : undefined;
  const afterHex = afterRgba ? hexOfRgba(afterRgba) : undefined;

  const name = nameOf(raw);
  const clash = name !== '' && taken.has(name);
  const sourceProblem = modifierPartProblem('from', source) ?? (beforeRgba ? undefined : copy.sourceUnknown);
  const canCreate = name !== '' && !clash && !sourceProblem;

  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: '9px 13px', fontFamily: MONO, fontSize: 13, color: C.stepText,
    background: C.colSurface, border: `1px solid ${C.inputBorder}`, borderRadius: 8, outline: 'none',
  };
  const numberInput: React.CSSProperties = { ...input, width: 64, flexShrink: 0, padding: '5px 8px', fontSize: 12, textAlign: 'right' };
  const rowLabel: React.CSSProperties = { width: 56, flexShrink: 0, fontFamily: SANS, fontSize: 12, color: C.label };

  return (
    <Modal
      title={copy.title}
      open={open}
      onClose={onClose}
      theme={theme}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>{copy.cancel}</Button>
          <Button variant="primary" disabled={!canCreate} onClick={() => { onCreate({ name, value }); onClose(); }} style={{ padding: '0 var(--spacing-21)' }}>
            {copy.create}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-13)', padding: 'var(--spacing-8)' }}>
        {/* The colour in and the colour out, side by side on one bar, split on a slant. */}
        <figure aria-label={copy.previewLabel} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            data-testid="color-modifier-preview"
            style={{ height: 64, borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.inputBorder}`, ...CHECKER, backgroundSize: '12px 12px', backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px' }}
          >
            <div style={{
              width: '100%', height: '100%',
              background: `linear-gradient(105deg, ${beforeHex ?? 'transparent'} 0 50%, ${afterHex ?? 'transparent'} 50% 100%)`,
              transition: 'background 0.12s ease-out',
            }} />
          </div>
          <figcaption style={{ display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontSize: 11, color: C.label }}>
            <span>{copy.before} <span style={{ color: C.stepText }}>{beforeHex ?? '—'}</span></span>
            <span>{copy.after} <span data-testid="color-modifier-after" style={{ color: C.stepText }}>{afterHex ?? '—'}</span></span>
          </figcaption>
        </figure>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.sourceLabel}</FieldLabel>
          <AutocompleteInput
            className="ac-input--plain"
            ariaLabel={copy.sourceLabel}
            value={source}
            onChange={setSource}
            onCommit={setSource}
            onCancel={() => {}}
            suggestions={suggestions}
            style={{ ...input, ...(sourceProblem ? { borderColor: C.danger } : {}) }}
          />
          {sourceProblem && <span role="alert" style={{ fontFamily: SANS, fontSize: 12, color: C.danger }}>{sourceProblem}</span>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.changeLabel}</FieldLabel>
          <SegmentedControl<ModifierChange> label={copy.changeLabel} options={['alpha', 'rgb']} value={change} onChange={setChange} format={c => copy.change[c]} />
          <span style={{ fontFamily: SANS, fontSize: 12, color: C.label }}>{copy.about[change]}</span>
        </div>

        {change === 'alpha' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={rowLabel}>{copy.opacityLabel}</span>
            <TrackSlider value={opacity / 100} onChange={x => setOpacity(clampTo(x * 100, 0, 100))} />
            <input
              type="number" min={0} max={100} aria-label={copy.opacityLabel}
              value={opacity}
              onChange={e => setOpacity(clampTo(Number(e.target.value) || 0, 0, 100))}
              style={numberInput}
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {MODIFIER_CHANNELS.map(ch => (
              <div key={ch} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={rowLabel}>{copy.channelLabel[ch]}</span>
                <TrackSlider
                  value={(offsets[ch] + OFFSET) / (2 * OFFSET)}
                  onChange={x => setOffsets(prev => ({ ...prev, [ch]: clampTo(x * 2 * OFFSET - OFFSET, -OFFSET, OFFSET) }))}
                />
                <input
                  type="number" min={-OFFSET} max={OFFSET} aria-label={copy.channelField(copy.channelLabel[ch])}
                  value={offsets[ch]}
                  onChange={e => setOffsets(prev => ({ ...prev, [ch]: clampTo(Number(e.target.value) || 0, -OFFSET, OFFSET) }))}
                  style={numberInput}
                />
              </div>
            ))}
          </div>
        )}

        <label style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.nameLabel}</FieldLabel>
          <input
            aria-label={copy.nameLabel}
            placeholder={copy.namePlaceholder}
            value={raw}
            spellCheck={false}
            onChange={e => setRaw(e.target.value)}
            style={input}
          />
          {clash && <span role="alert" style={{ fontFamily: SANS, fontSize: 12, color: C.danger }}>{copy.nameTaken(name)}</span>}
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FieldLabel>{copy.valueLabel}</FieldLabel>
          <code data-testid="color-modifier-value" style={{ ...input, background: C.panel, overflowWrap: 'anywhere' }}>{value}</code>
        </div>
      </div>
    </Modal>
  );
}
