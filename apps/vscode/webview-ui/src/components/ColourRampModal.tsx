// ── ColourRampModal — "Generate Shades Set" (TOK-6 / TOK-28) ───────────────
//
// Two-column modal: ramp configuration (left) + live preview (right). The
// colour ramp is produced by the shared TOK-28 engine in utils/color.ts; this
// component owns only presentation + interaction, never colour maths.
//
// Figma: node 444:10138. Figma's semantic token names (surface-active,
// action-primary, …) are mapped here onto the project's real token inventory.

import { useEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert, CircleCheck } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { C, MONO, SANS, ColorPicker, FieldLabel, SectionLabel, useDrag } from './ColourPicker';
import {
  CHECKER, DEFAULT_TRANSPARENCY, applyTransparency, generateColorRamp, hexToHsl, isValidColor, lightnessAtSquarePoint, toHex,
  type StepCount, type StepSpec, type CurveMode, type RampStep,
  type TransparencyDirection, type TransparencyMode,
} from '../utils/color';
import { DEFAULT_SEED_STEP, rowAt, type RampParams } from '../utils/rampParams';
import { rampCopy } from '../utils/rampCopy';
import { HelpTip } from './HelpTip';

const STEP_OPTIONS: StepCount[] = [5, 10, 20];
const CURVE_OPTIONS: CurveMode[] = ['linear', 'ease-in', 'ease-out'];
const CURVE_LABEL: Record<CurveMode, string> = { linear: 'Linear', 'ease-in': 'Ease-in', 'ease-out': 'Ease-out' };

const MODE_OPTIONS: TransparencyMode[] = ['off', 'shades', 'flat'];
const MODE_LABEL: Record<TransparencyMode, string> = { off: 'Off', shades: 'Shaded', flat: 'Flat' };

const DIRECTION_OPTIONS: TransparencyDirection[] = ['increase', 'decrease', 'flat'];
const DIRECTION_LABEL: Record<TransparencyDirection, string> = { increase: 'Increases', decrease: 'Decreases', flat: 'Flat' };

/** An existing colour set the modal is re-running the generator over. */
export interface RegenerateTarget {
  /** Array prefix, with leading dashes — e.g. `--shade-brand`. */
  prefix: string;
  /** Current members in step order, with their numeric step and current value. */
  tokens: Array<{ name: string; step: number; hex: string }>;
}

interface Props {
  open:        boolean;
  onClose:     () => void;
  theme?:      'light' | 'dark';
  /** Initial seed colour (hex). Defaults to the brand blue. */
  initialSeed?: string;
  /**
   * Present when re-running the generator over an existing set; absent for the
   * create flow. Switches the modal into regenerate mode: the step count
   * defaults to the set's own, the prefix is fixed, and the footer states what
   * changing the step count will do to the existing variables.
   */
  regenerate?: RegenerateTarget;
  /**
   * Controls to open with instead of the defaults: the ones a set was generated
   * with, or a best guess at them. The seed colour then comes from `initialSeed`.
   */
  initialParams?: RampParams;
  /** The token the seed colour is read from. It sets the colour, so the field is not editable. */
  seedToken?: string;
  /** Fired on Generate with the chosen prefix, the resolved ramp, and what made it. */
  onGenerate?: (prefix: string, ramp: RampStep[], used: RampUsed) => void;
  /** Fired on Regenerate. `ramp` is keyed by step; the extension maps it onto names. */
  onRegenerate?: (prefix: string, ramp: RampStep[], used: RampUsed) => void;
}

/** What the controls were set to when the ramp was made — what a set keeps to be regenerated as it was. */
export interface RampUsed { seedColour: string; params: RampParams }

// ── Segmented control (step count) ──────────────────────────────────────────

export function SegmentedControl<T extends string | number>({
  options, value, onChange, format, disabled = false, label,
}: {
  options: T[];
  value:   T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
  /** Dimmed and inert — the setting does not apply to the current choices. */
  disabled?: boolean;
  /** Accessible name for the group. */
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} aria-disabled={disabled || undefined} style={{
      display: 'flex', width: '100%', gap: 0,
      background: C.panel, border: `1px solid ${C.inputBorder}`,
      borderRadius: 8, padding: 5, boxSizing: 'border-box',
      opacity: disabled ? 0.5 : 1, pointerEvents: disabled ? 'none' : 'auto',
    }}>
      {options.map(opt => {
        const active = opt === value;
        return (
          <button
            key={String(opt)}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(opt)}
            style={{
              flex: 1, border: 'none', cursor: 'pointer',
              padding: '4px 8px', borderRadius: 6,
              fontFamily: SANS, fontSize: 12, lineHeight: '18px', textAlign: 'center',
              background:  active ? C.accentFill : 'transparent',
              color:       active ? C.onAccent : C.label,
              fontWeight:  active ? 600 : 400,
              boxShadow:   active ? '0px 1px 1px rgba(0,0,0,0.05)' : 'none',
              transition:  'background 0.1s, color 0.1s',
            }}
          >
            {format ? format(opt) : String(opt)}
          </button>
        );
      })}
    </div>
  );
}

// ── Track slider ─────────────────────────────────────────────────────────────

export function TrackSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { ref, begin } = useDrag(x => onChange(x));
  return (
    <div
      ref={ref}
      onPointerDown={begin}
      style={{ position: 'relative', width: '100%', height: 16, display: 'flex', alignItems: 'center', cursor: 'pointer' }}
    >
      <div style={{ width: '100%', height: 4, borderRadius: 9999, background: C.track }} />
      <div style={{
        position: 'absolute', left: `calc(${value * 100}% - 7px)`,
        width: 14, height: 14, borderRadius: 9999,
        background: C.thumb, border: `2px solid ${C.accent}`,
        boxShadow: '0px 1px 2px rgba(0,0,0,0.2)', pointerEvents: 'none',
      }} />
    </div>
  );
}

// ── Slider readout ───────────────────────────────────────────────────────────

/**
 * The number shown beside a TrackSlider, typed into directly. It reads as the plain
 * accent figure until hovered or focused. Enter or leaving the field keeps what was
 * typed, rounded to `decimals` and held between `min` and `max`; Escape, or text that
 * is not a number, puts the value back. ↑ and ↓ step by one in the last decimal, by
 * ten with Shift.
 */
export function SliderReadout({ value, onCommit, min, max, decimals, label, disabled = false }: {
  value: number; onCommit: (v: number) => void; min: number; max: number; decimals: number; label: string;
  /** The setting does not apply to the current choices: shown, not editable. */
  disabled?: boolean;
}) {
  const shown = value.toFixed(decimals);
  const [draft, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  useEffect(() => { if (!focused) { setDraft(shown); } }, [shown, focused]);
  const step = 10 ** -decimals;
  const fit = (n: number) => Number(Math.min(max, Math.max(min, n)).toFixed(decimals));
  const commit = () => {
    const n = Number(draft.trim());
    if (draft.trim() !== '' && Number.isFinite(n)) { onCommit(fit(n)); setDraft(fit(n).toFixed(decimals)); } else { setDraft(shown); }
  };
  return (
    <input
      aria-label={label}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      inputMode="decimal"
      value={draft}
      size={Math.max(4, shown.length)}
      onChange={e => setDraft(e.target.value)}
      onFocus={e => { setFocused(true); e.target.select(); }}
      onBlur={() => { setFocused(false); commit(); }}
      onKeyDown={e => {
        if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); }
        if (e.key === 'Escape') { e.stopPropagation(); setDraft(shown); (e.target as HTMLInputElement).blur(); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = fit(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
          onCommit(next); setDraft(next.toFixed(decimals));
        }
      }}
      style={{
        width: `${Math.max(4, shown.length) + 1}ch`, boxSizing: 'content-box', padding: '1px 4px', margin: '-2px -5px -2px 0',
        fontFamily: MONO, fontSize: 11, fontWeight: 700, color: C.accent, textAlign: 'right',
        background: focused ? C.colSurface : 'transparent',
        border: `1px solid ${focused ? C.seedEdge : hovered ? C.inputBorder : 'transparent'}`, borderRadius: 4, outline: 'none',
        cursor: 'text',
      }}
    />
  );
}

// ── Range slider (opacity) ───────────────────────────────────────────────────

/**
 * A track with two thumbs, or one (`single`). Dragging moves whichever thumb is
 * nearer the pointer, and the two never cross. A single thumb is the top of the
 * range, so the same `max` serves a flat opacity.
 */
export function RangeSlider({ min, max, onChange, single = false, label }: {
  min: number; max: number; single?: boolean; label: string;
  onChange: (range: { min: number; max: number }) => void;
}) {
  const grab = useRef<'min' | 'max'>('max');
  const { ref, begin } = useDrag(x => {
    const v = Math.round(x * 100) / 100;
    if (grab.current === 'min') { onChange({ min: Math.min(v, max), max }); }
    else                        { onChange({ min: Math.min(min, v), max: Math.max(v, min) }); }
  });
  const lo = single ? 0 : min;

  const thumb = (value: number, name: string) => (
    <div
      role="slider" aria-label={`${label} ${name}`} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      style={{
        position: 'absolute', left: `calc(${value * 100}% - 7px)`, top: 1,
        width: 14, height: 14, borderRadius: 9999, boxSizing: 'border-box',
        background: C.thumb, border: `2px solid ${C.accent}`,
        boxShadow: '0px 1px 2px rgba(0,0,0,0.2)', pointerEvents: 'none',
      }}
    />
  );

  return (
    <div
      ref={ref}
      onPointerDown={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        grab.current = single || Math.abs(x - max) <= Math.abs(x - min) ? 'max' : 'min';
        begin(e);
      }}
      style={{ position: 'relative', width: '100%', height: 16, cursor: 'pointer' }}
    >
      <div style={{ position: 'absolute', left: 0, right: 0, top: 6, height: 4, borderRadius: 9999, background: C.track }} />
      <div style={{
        position: 'absolute', top: 6, height: 4, borderRadius: 9999, background: C.accent,
        left: `${lo * 100}%`, width: `${(max - lo) * 100}%`,
      }} />
      {!single && thumb(min, 'minimum')}
      {thumb(max, single ? 'value' : 'maximum')}
    </div>
  );
}

// ── Preview swatch row ───────────────────────────────────────────────────────

/** A colour over the checkerboard, so a translucent step shows how translucent. */
function StepSwatch({ colour, seed }: { colour: string; seed: boolean }) {
  return (
    <div style={{
      ...CHECKER, width: 48, height: 40, borderRadius: 4, flexShrink: 0, overflow: 'hidden',
      border: `1px solid ${C.swatchEdge}`, boxSizing: 'border-box',
      boxShadow: seed ? '0px 1px 2px rgba(0,0,0,0.05)' : undefined,
    }}>
      <div style={{ width: '100%', height: '100%', background: colour }} />
    </div>
  );
}

/** The step's opacity, shown only while transparency is on. */
function OpacityChip({ alpha, accent }: { alpha: number; accent: boolean }) {
  return (
    <span
      title={`${Math.round(alpha * 100)}% opaque`}
      style={{
        fontFamily: SANS, fontSize: 10, fontWeight: 700, lineHeight: '15px', borderRadius: 4, padding: '0 4px',
        color:      accent ? C.accent : C.stepText,
        background: accent ? C.seedTint : C.track,
      }}
    >
      {Math.round(alpha * 100)}%
    </span>
  );
}

function SwatchRow({ step, showOpacity }: { step: RampStep; showOpacity: boolean }) {
  const alpha = step.alpha ?? 1;
  if (step.isSeed) {
    return (
      <div data-step={step.step} style={{
        display: 'flex', gap: 12, alignItems: 'center', padding: 5,
        borderRadius: 8, background: C.seedBg,
        border: `1px solid ${C.seedEdge}`, boxShadow: '0px 1px 1px rgba(0,0,0,0.05)',
      }}>
        <StepSwatch colour={step.hex} seed />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontFamily: SANS, fontSize: 12, fontWeight: 700, color: C.accent }}>{step.step}</span>
            <span style={{
              fontFamily: SANS, fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '-0.5px', color: C.accent, background: C.seedTint,
              borderRadius: 4, padding: '0 4px', lineHeight: '15px',
            }}>SEED</span>
            {showOpacity && <OpacityChip alpha={alpha} accent />}
          </div>
          <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, color: C.accent }}>{step.hex}</span>
        </div>
      </div>
    );
  }
  return (
    <div data-step={step.step} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 4, borderRadius: 8 }}>
      <StepSwatch colour={step.hex} seed={false} />
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontFamily: SANS, fontSize: 12, fontWeight: 500, color: C.stepText }}>{step.step}</span>
          {showOpacity && <OpacityChip alpha={alpha} accent={false} />}
        </div>
        <span style={{ fontFamily: MONO, fontSize: 11, color: C.label }}>{step.hex}</span>
      </div>
    </div>
  );
}

// ── Regeneration outcome ─────────────────────────────────────────────────────

/**
 * What picking this step count will do to the set that already exists.
 *
 * The comparison is on *count*, not on which step numbers happen to line up:
 * fewer shades than variables means some variables must share one, which is the
 * lossy case the warning exists for.
 */
function regenerationNotice(chosen: number, current: number) {
  return chosen < current
    ? {
        danger: true,
        Icon:   TriangleAlert,
        text:   'Smaller number of shades selected, vars would be reassigned to the nearest shade',
      }
    : {
        danger: false,
        Icon:   CircleCheck,
        text:   "Colors will be re-generated onto the same variables' names.",
      };
}

/**
 * Seed a regeneration from the set's step-500 member, falling back to its middle
 * shade. The generator pins the seed to the 500 slot, so opening the modal and
 * regenerating with nothing changed reproduces roughly what is already there —
 * the baseline a user expects before they start adjusting.
 */
function seedFromTarget(target: RegenerateTarget): string | undefined {
  if (target.tokens.length === 0) { return undefined; }
  const at500 = target.tokens.find(t => t.step === 500);
  const chosen = at500 ?? target.tokens[Math.floor((target.tokens.length - 1) / 2)];
  return toHex(chosen.hex) ?? undefined;
}

// ── ColourRampModal ──────────────────────────────────────────────────────────

export function ColourRampModal({
  open, onClose, theme = 'light', initialSeed = '#006EFF', regenerate, initialParams, seedToken, onGenerate, onRegenerate,
}: Props) {
  const [seed,    setSeed]    = useState(initialSeed);
  const [steps,   setSteps]   = useState<number>(10);
  const [spacing, setSpacing] = useState(0.5);
  const [seedStep, setSeedStep] = useState(DEFAULT_SEED_STEP);
  // Lightness of the lightest / darkest shade once dragged on the square; undefined while `spacing` decides.
  const [ends, setEnds] = useState<{ lightEnd?: number; darkEnd?: number }>({});
  // Transparency (ColorGen3): off, or a fade over the steps. The opacity curve is
  // its own control; the colour ramp's lightness easing is not offered.
  const [tMode,      setTMode]      = useState<TransparencyMode>(DEFAULT_TRANSPARENCY.mode);
  const [tDirection, setTDirection] = useState<TransparencyDirection>(DEFAULT_TRANSPARENCY.direction);
  const [tCurve,     setTCurve]     = useState<CurveMode>(DEFAULT_TRANSPARENCY.curve);
  const [opacity,    setOpacity]    = useState({ min: DEFAULT_TRANSPARENCY.min, max: DEFAULT_TRANSPARENCY.max });
  const [prefix,  setPrefix]  = useState('');

  // The set's own step numbers, which are usually not one of the canned scales —
  // shade-brand is 11 shades (50…950), shade-neutral is 22.
  const nativeSteps = regenerate?.tokens.map(t => t.step) ?? [];
  const nativeCount = nativeSteps.length;

  // Offer the set's real count alongside the canned ones, deduped when it is
  // already 5, 10 or 20.
  const stepOptions = useMemo(() => {
    const all = new Set<number>(STEP_OPTIONS);
    if (nativeCount > 0) { all.add(nativeCount); }
    return [...all].sort((a, b) => a - b);
  }, [nativeCount]);

  // Reset each time the modal opens, so a regeneration always starts from the
  // set as it stands rather than from whatever the last session left behind.
  useEffect(() => {
    if (!open) { return; }
    if (regenerate) {
      setSeed(initialParams ? initialSeed : seedFromTarget(regenerate) ?? initialSeed);
      setSteps(initialParams?.steps ?? (nativeCount || 10));
      setPrefix(regenerate.prefix);
    } else {
      setSeed(initialSeed);
      setSteps(initialParams?.steps ?? 10);
      setPrefix('');
    }
    const t = initialParams?.transparency;
    setSeedStep(initialParams?.seedStep ?? DEFAULT_SEED_STEP);
    setSpacing(initialParams?.spacing ?? 0.5);
    setEnds({
      ...(initialParams?.lightEnd !== undefined ? { lightEnd: initialParams.lightEnd } : {}),
      ...(initialParams?.darkEnd  !== undefined ? { darkEnd:  initialParams.darkEnd }  : {}),
    });
    setTMode(t?.mode ?? DEFAULT_TRANSPARENCY.mode);
    setTDirection(t?.direction ?? DEFAULT_TRANSPARENCY.direction);
    setTCurve(t?.curve ?? DEFAULT_TRANSPARENCY.curve);
    setOpacity({ min: t?.min ?? DEFAULT_TRANSPARENCY.min, max: t?.max ?? DEFAULT_TRANSPARENCY.max });
    // `regenerate` and `initialParams` are fresh objects each render; their identity is not the signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSeed, regenerate?.prefix, nativeCount, JSON.stringify(initialParams)]);

  const hsl   = useMemo(() => hexToHsl(seed) ?? { h: 0, s: 0, l: 0 }, [seed]);
  const valid = isValidColor(seed);

  // Picking the native count regenerates onto the set's own step names; the
  // canned counts use their standard scales.
  // A count that is neither the set's nor a canned one (the set's own, left over once the modal closes and
  // its target is gone) has no scale of its own: the default stands in until the modal opens again.
  const stepSpec: StepSpec = steps === nativeCount && nativeCount > 0
    ? nativeSteps
    : STEP_OPTIONS.includes(steps as StepCount) ? (steps as StepCount) : 10;

  const shades = useMemo(
    () => (valid ? generateColorRamp(seed, stepSpec, { spacing, seedStep, ...ends }) : []),
    // stepSpec is derived from `steps`; depending on the array identity would
    // regenerate on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed, steps, nativeCount, spacing, seedStep, ends, valid],
  );

  const ramp = useMemo(
    () => applyTransparency(shades, seed, {
      mode: tMode, direction: tDirection, curve: tCurve, min: opacity.min, max: opacity.max,
    }),
    [shades, seed, tMode, tDirection, tCurve, opacity],
  );

  // What this ramp was made with, as a set keeps it. The seed step is the one the
  // engine used, which differs from `seedStep` when the scale lacks that step.
  const used = useMemo((): RampUsed => ({
    seedColour: toHex(seed) ?? seed,
    params: {
      steps: shades.length,
      stepNames: shades.map(r => r.step),
      seedStep: shades.find(r => r.isSeed)?.step ?? seedStep,
      spacing, curve: 'linear', ...ends,
      ...(tMode !== 'off' ? { transparency: { mode: tMode, direction: tDirection, curve: tCurve, min: opacity.min, max: opacity.max } } : {}),
    },
  }), [seed, shades, seedStep, spacing, ends, tMode, tDirection, tCurve, opacity]);

  // The seed moves to whichever row the pointer is over, so it can be dragged
  // along the preview. Rows are found by their step, not by position in `ramp`.
  const listRef = useRef<HTMLDivElement>(null);
  const placeSeedAt = (clientY: number) => {
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-step]') ?? [])];
    const hit = rowAt(rows.map(r => r.getBoundingClientRect()), clientY);
    const step = hit >= 0 ? Number(rows[hit].dataset.step) : NaN;
    if (Number.isFinite(step)) { setSeedStep(step); }
  };
  // An end dragged on the square takes the lightness nearest the pointer along the seed's ramp curve.
  const dragEnd = (end: 'light' | 'dark', at: { x: number; y: number }) => {
    const l = lightnessAtSquarePoint(seed, at);
    if (l === null) { return; }
    const value = Math.round(l * 1000) / 1000;
    setEnds(prev => (end === 'light' ? { ...prev, lightEnd: value } : { ...prev, darkEnd: value }));
  };
  const moveSeed = (by: number) => {
    const names = shades.map(r => r.step);
    const at = names.indexOf(shades.find(r => r.isSeed)?.step ?? seedStep);
    const next = names[Math.min(names.length - 1, Math.max(0, at + by))];
    if (next !== undefined) { setSeedStep(next); }
  };

  const transparent = tMode !== 'off';
  const flatOpacity = tDirection === 'flat';
  const pct = (n: number) => `${Math.round(n * 100)}%`;

  const notice = regenerate ? regenerationNotice(steps, nativeCount) : null;
  const canGenerate = valid && prefix.trim().length > 0;

  return (
    <Modal
      title={regenerate ? 'Regenerate Shades Set' : 'Generate Shades Set'}
      open={open}
      onClose={onClose}
      theme={theme}
      width={900}
      flushBody
      footer={
        <>
          {/* The Modal footer is space-between, so this first child sits left
              of the buttons without any extra layout. */}
          {notice ? (
            <span style={{
              display: 'flex', alignItems: 'center', gap: 6, minWidth: 0,
              fontFamily: SANS, fontSize: 12, lineHeight: '18px',
              color: notice.danger ? C.danger : C.label,
            }}>
              <notice.Icon size={14} strokeWidth={2} style={{ flexShrink: 0 }} />
              {notice.text}
            </span>
          ) : <span />}
          <div style={{ display: 'flex', gap: 'var(--modal-padding)', flexShrink: 0 }}>
            <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!canGenerate}
              onClick={() => {
                if (regenerate) { onRegenerate?.(regenerate.prefix, ramp, used); }
                else            { onGenerate?.(prefix.trim(), ramp, used); }
                onClose();
              }}
              style={{ padding: '0 var(--spacing-21)' }}>
              {regenerate ? 'Regenerate' : 'Generate'}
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
          <SectionLabel>Ramp Configuration</SectionLabel>

          {/* Collection prefix */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Collection Prefix</FieldLabel>
            <input
              value={prefix}
              onChange={e => setPrefix(e.target.value)}
              placeholder="color-brand"
              spellCheck={false}
              // Regenerating writes onto variables that already exist; changing
              // the prefix here would be a rename, which is its own operation.
              readOnly={!!regenerate}
              title={regenerate ? 'Rename the array from its context menu' : undefined}
              style={{
                width: '100%', boxSizing: 'border-box', padding: '10px 13px 11px',
                fontFamily: MONO, fontSize: 13,
                color: regenerate ? C.label : C.stepText,
                background: C.colSurface, border: `1px solid ${C.inputBorder}`,
                borderRadius: 8, outline: 'none',
                cursor: regenerate ? 'not-allowed' : 'text',
              }}
            />
          </div>

          {/* Seed colour */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <FieldLabel>Seed Colour</FieldLabel>
            {seedToken && (
              <span title={rampCopy.linkedHint} style={{ fontFamily: SANS, fontSize: 12, lineHeight: '18px', color: C.label }}>
                {rampCopy.linkedTo(seedToken.replace(/^--/, ''))}
              </span>
            )}
            <div style={{ position: 'relative', width: '100%' }}>
              <div style={{
                position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                width: 16, height: 16, borderRadius: 9999, flexShrink: 0,
                background: valid ? seed : 'transparent',
                border: `1px solid ${C.inputBorder}`, boxShadow: '0px 1px 2px rgba(0,0,0,0.05)',
              }} />
              <input
                value={seed}
                onChange={e => setSeed(e.target.value)}
                spellCheck={false}
                readOnly={!!seedToken}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '9px 13px 9px 41px',
                  fontFamily: MONO, fontSize: 13, color: seedToken ? C.label : C.accent,
                  background: C.colSurface, border: `1px solid ${C.inputBorder}`,
                  borderRadius: 8, outline: 'none',
                }}
              />
            </div>
            <ColorPicker seed={seed} hsl={hsl} ramp={tMode === 'flat' ? shades.filter(r => r.isSeed) : shades} onChange={setSeed} onEndDrag={dragEnd} readOnly={!!seedToken} />
          </div>

          {/* Step count */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Step Count</FieldLabel>
            <SegmentedControl options={stepOptions} value={steps} onChange={setSteps} />
          </div>

          {/* Seed shade — set by dragging the seed in the preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FieldLabel>{rampCopy.seedShade}</FieldLabel>
                <HelpTip content={rampCopy.seedShadeHint} label={rampCopy.seedShadeHelpLabel} placement="right" />
              </span>
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, color: C.accent }}>{used.params.seedStep}</span>
            </div>
          </div>

          {/* Spacing */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FieldLabel>Spacing</FieldLabel>
                <HelpTip content={rampCopy.spacingHint} label={rampCopy.spacingHelpLabel} placement="right" />
              </span>
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, color: C.accent }}>
                {spacing.toFixed(1)}
              </span>
            </div>
            <TrackSlider value={spacing} onChange={v => { setSpacing(v); setEnds({}); }} />
          </div>

          {/* Transparency — the controls below it only apply while it is on */}
          <div style={{ display: 'flex', flexDirection: 'row', gap: 8.5 }}>
            <FieldLabel>Transparency</FieldLabel>
            <SegmentedControl
              label="Transparency" options={MODE_OPTIONS} value={tMode} onChange={setTMode}
              format={m => MODE_LABEL[m]}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'row', gap: 8.5 }}>
            <FieldLabel>Transparency across steps</FieldLabel>
            <SegmentedControl
              label="Transparency across steps" options={DIRECTION_OPTIONS} value={tDirection}
              onChange={setTDirection} format={d => DIRECTION_LABEL[d]} disabled={!transparent}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'row', gap: 8.5 }}>
            <FieldLabel>Transparency curve</FieldLabel>
            <SegmentedControl
              label="Transparency curve" options={CURVE_OPTIONS} value={tCurve} onChange={setTCurve}
              format={c => CURVE_LABEL[c]} disabled={!transparent || flatOpacity}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: transparent ? 1 : 0.5, pointerEvents: transparent ? 'auto' : 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <FieldLabel>{flatOpacity ? 'Opacity' : 'Opacity range'}</FieldLabel>
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 700, color: C.accent }}>
                {flatOpacity ? pct(opacity.max) : `${pct(opacity.min)} – ${pct(opacity.max)}`}
              </span>
            </div>
            <RangeSlider
              label={flatOpacity ? 'Opacity' : 'Opacity range'} min={opacity.min} max={opacity.max}
              single={flatOpacity} onChange={setOpacity}
            />
          </div>

        </div>

        {/* ── Right: preview ──────────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, padding: 24, background: C.panel, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionLabel>Preview</SectionLabel>
            <span style={{
              fontFamily: MONO, fontSize: 11, fontWeight: 500, color: C.label,
              background: C.track, borderRadius: 4, padding: '2px 8px',
            }}>{ramp.length} Steps</span>
          </div>
          <div
            ref={listRef}
            role="group" tabIndex={0} aria-label={rampCopy.previewLabel}
            onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); placeSeedAt(e.clientY); }}
            onPointerMove={e => { if (e.buttons === 1) { placeSeedAt(e.clientY); } }}
            onKeyDown={e => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); moveSeed(e.key === 'ArrowUp' ? -1 : 1); }
            }}
            style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingRight: 8, display: 'flex', flexDirection: 'column', gap: 4, cursor: 'ns-resize', touchAction: 'none', userSelect: 'none' }}
          >
            {ramp.map(step => <SwatchRow key={step.step} step={step} showOpacity={transparent} />)}
          </div>
        </div>
      </div>
    </Modal>
  );
}
