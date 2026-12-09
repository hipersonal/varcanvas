// ── SpacingScaleModal — "Generate Spacing Set" ──────────────────────────────
//
// Structural twin of ColourRampModal ("Generate Shades Set"): two-column
// modal, ramp configuration (left) + live preview (right). The scale is
// produced by the shared generator in utils/spacing.ts; this component owns
// only presentation + interaction, never scale maths.

import { useEffect, useMemo, useState } from 'react';
import { TriangleAlert, CircleCheck } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { SegmentedControl, SliderReadout, TrackSlider } from './ColourRampModal';
import {
  generateSpacingScale, formatSpacingValue,
  type SpacingScaleType, type SpacingUnit, type SpacingStep,
} from '../utils/spacing';

// ── Design tokens — same semantic bindings as ColourRampModal ──────────────

const C = {
  accent:      'var(--seed-primary)',
  onAccent:    'var(--btn-primary-label)',
  colSurface:  'var(--surface-workspace)',
  panel:       'var(--surface-row-header)',
  inputBorder: 'var(--outline-subdued)',
  track:       'var(--outline-subdued)',
  label:       'var(--text-secondary)',
  stepText:    'var(--text-primary)',
  danger:      'var(--seed-danger)',
} as const;

const MONO = "'JetBrains Mono', monospace";
const SANS = 'Inter, sans-serif';

const SCALE_TYPES: SpacingScaleType[] = ['linear', 'geometric', 'fibonacci'];
const UNITS:       SpacingUnit[]      = ['px', 'rem', 'em'];
const STEP_COUNT_OPTIONS = [4, 6, 8, 10];
const RATIO_MIN = 1.1;
const RATIO_MAX = 4;
/** A ratio is kept to two decimals, as it is shown: 2.00 is 2, so 2px × 2 gives 4, 8 … 512 and not 518. */
const roundRatio = (r: number) => Math.min(RATIO_MAX, Math.max(RATIO_MIN, Math.round(r * 100) / 100));

/** An existing spacing set the modal is re-running the generator over. */
export interface SpacingRegenerateTarget {
  /** Array prefix, with leading dashes — e.g. `--space-brand`. */
  prefix: string;
  /** Current members in step order, with their numeric step, value and unit. */
  tokens: Array<{ name: string; step: number; value: number; unit: SpacingUnit }>;
}

interface Props {
  open:        boolean;
  onClose:     () => void;
  theme?:      'light' | 'dark';
  regenerate?: SpacingRegenerateTarget;
  /**
   * The units on offer, the first the default. Left out, px, rem and em. With one, there is no choice to show:
   * the Figma plugin's numbers have no unit, so it offers px alone.
   */
  units?: SpacingUnit[];
  /** Fired on Generate with the chosen prefix, the resolved scale, and unit. */
  onGenerate?: (prefix: string, steps: SpacingStep[], unit: SpacingUnit) => void;
  /** Fired on Regenerate. `steps` is keyed by step; the extension maps it onto names. */
  onRegenerate?: (prefix: string, steps: SpacingStep[], unit: SpacingUnit) => void;
}

// ── Field label ─────────────────────────────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ fontFamily: SANS, fontSize: 12, color: C.label, lineHeight: '18px' }}>
      {children}
    </span>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ fontFamily: SANS, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.1px', color: C.label, lineHeight: '16px' }}>
      {children}
    </span>
  );
}

// ── Preview row — a proportional bar stands in for the colour swatch ───────

function ScaleRow({ prefix, step, unit, maxValue }: {
  prefix: string; step: SpacingStep; unit: SpacingUnit; maxValue: number;
}) {
  const pct = maxValue > 0 ? Math.max(4, (step.value / maxValue) * 100) : 4;
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 4, borderRadius: 8 }}>
      <div style={{ width: 48, flexShrink: 0, display: 'flex', alignItems: 'center' }}>
        <div style={{ width: `${pct}%`, height: 8, borderRadius: 9999, background: C.accent }} />
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 8 }}>
        <span style={{ fontFamily: SANS, fontSize: 12, fontWeight: 500, color: C.stepText }}>
          {`${prefix}-${step.step}`}
        </span>
        <span style={{ fontFamily: MONO, fontSize: 11, color: C.label }}>
          {formatSpacingValue(step.value, unit)}
        </span>
      </div>
    </div>
  );
}

// ── Regeneration outcome — same rule as the colour modal, "step" wording ───

function regenerationNotice(chosen: number, current: number) {
  return chosen < current
    ? {
        danger: true,
        Icon:   TriangleAlert,
        text:   'Smaller number of steps selected, vars would be reassigned to the nearest step',
      }
    : {
        danger: false,
        Icon:   CircleCheck,
        text:   "Sizes will be re-generated onto the same variables' names.",
      };
}

/**
 * Seed a regeneration from the set's smallest member. Unlike the colour
 * ramp's symmetric seed-at-the-middle, every scale type here is generated
 * forward from `base` (index 0), so the smallest existing value is the one
 * that reproduces roughly what's already there when nothing is touched.
 */
function seedFromTarget(target: SpacingRegenerateTarget): { base: number; unit: SpacingUnit; ratio?: number } | undefined {
  if (target.tokens.length === 0) { return undefined; }
  const sorted = [...target.tokens].sort((a, b) => a.value - b.value);
  const base   = sorted[0].value;
  const unit   = sorted[0].unit;
  // Best-effort ratio inference for a geometric-looking set — falls back to
  // the default when the set doesn't resemble one (or is too short to tell).
  if (sorted.length >= 2 && base > 0) {
    const inferred = sorted[1].value / base;
    if (Number.isFinite(inferred) && inferred > 1.01 && inferred <= RATIO_MAX) {
      return { base, unit, ratio: roundRatio(inferred) };
    }
  }
  return { base, unit };
}

// ── SpacingScaleModal ────────────────────────────────────────────────────────

export function SpacingScaleModal({
  open, onClose, theme = 'light', regenerate, units = UNITS, onGenerate, onRegenerate,
}: Props) {
  const [base,      setBase]      = useState(1);
  const [unit,      setUnit]      = useState<SpacingUnit>(units[0]);
  const [scaleType, setScaleType] = useState<SpacingScaleType>('geometric');
  const [ratio,     setRatio]     = useState(2);
  const [stepCount, setStepCount] = useState(8);
  const [prefix,    setPrefix]    = useState('');

  const nativeCount = regenerate?.tokens.length ?? 0;
  const stepCountOptions = useMemo(() => {
    const all = new Set<number>(STEP_COUNT_OPTIONS);
    if (nativeCount > 0) { all.add(nativeCount); }
    return [...all].sort((a, b) => a - b);
  }, [nativeCount]);

  // Reset each time the modal opens, so a regeneration always starts from the
  // set as it stands rather than from whatever the last session left behind.
  useEffect(() => {
    if (!open) { return; }
    if (regenerate) {
      const seed = seedFromTarget(regenerate);
      setBase(seed?.base ?? 1);
      setUnit(seed && units.includes(seed.unit) ? seed.unit : units[0]);
      setRatio(seed?.ratio ?? 2);
      setScaleType('geometric');
      setStepCount(nativeCount || 8);
      setPrefix(regenerate.prefix);
    } else {
      setBase(1);
      setUnit(units[0]);
      setScaleType('geometric');
      setRatio(2);
      setStepCount(8);
      setPrefix('');
    }
    // `regenerate` is a fresh object each render; its identity is not the signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, regenerate?.prefix, nativeCount]);

  const ratioPos = (ratio - RATIO_MIN) / (RATIO_MAX - RATIO_MIN);
  const validBase = Number.isFinite(base) && base > 0;

  const steps = useMemo(
    () => (validBase ? generateSpacingScale(base, stepCount, scaleType, { ratio }) : []),
    [validBase, base, stepCount, scaleType, ratio],
  );
  const maxValue = steps.length > 0 ? steps[steps.length - 1].value : 0;

  const notice = regenerate ? regenerationNotice(stepCount, nativeCount) : null;
  const canGenerate = validBase && prefix.trim().length > 0;

  return (
    <Modal
      title={regenerate ? 'Regenerate Spacing Set' : 'Generate Spacing Set'}
      open={open}
      onClose={onClose}
      theme={theme}
      width={900}
      flushBody
      footer={
        <>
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
          <div style={{ display: 'flex', gap: 'var(--spacing-8)', flexShrink: 0 }}>
            <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!canGenerate}
              onClick={() => {
                if (regenerate) { onRegenerate?.(regenerate.prefix, steps, unit); }
                else            { onGenerate?.(prefix.trim(), steps, unit); }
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
          <SectionLabel>Scale Configuration</SectionLabel>

          {/* Base value */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <FieldLabel>Base Value</FieldLabel>
            <input
              type="number"
              min={0}
              step="any"
              value={base}
              onChange={e => setBase(e.target.valueAsNumber)}
              style={{
                width: '100%', boxSizing: 'border-box', padding: '9px 13px',
                fontFamily: MONO, fontSize: 13, color: C.stepText,
                background: C.colSurface, border: `1px solid ${C.inputBorder}`,
                borderRadius: 8, outline: 'none',
              }}
            />
          </div>

          {/* Unit — only where there is more than one to choose */}
          {units.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
              <FieldLabel>Unit</FieldLabel>
              <SegmentedControl options={units} value={unit} onChange={setUnit} />
            </div>
          )}

          {/* Scale type */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Scale Type</FieldLabel>
            <SegmentedControl
              options={SCALE_TYPES}
              value={scaleType}
              onChange={setScaleType}
              format={v => v[0].toUpperCase() + v.slice(1)}
            />
          </div>

          {/* Ratio — geometric only */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: scaleType === 'geometric' ? 1 : 0.4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <FieldLabel>Ratio</FieldLabel>
              <SliderReadout label="Ratio" value={ratio} onCommit={setRatio} min={RATIO_MIN} max={RATIO_MAX} decimals={2} disabled={scaleType !== 'geometric'} />
            </div>
            <div style={{ pointerEvents: scaleType === 'geometric' ? 'auto' : 'none' }}>
              <TrackSlider
                value={ratioPos}
                onChange={pos => setRatio(roundRatio(RATIO_MIN + pos * (RATIO_MAX - RATIO_MIN)))}
              />
            </div>
          </div>

          {/* Step count */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Step Count</FieldLabel>
            <SegmentedControl options={stepCountOptions} value={stepCount} onChange={setStepCount} />
          </div>

          {/* Prefix */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8.5 }}>
            <FieldLabel>Collection Prefix</FieldLabel>
            <input
              value={prefix}
              onChange={e => setPrefix(e.target.value)}
              placeholder="space-brand"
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
        </div>

        {/* ── Right: preview ──────────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, padding: 24, background: C.panel, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionLabel>Preview</SectionLabel>
            <span style={{
              fontFamily: MONO, fontSize: 11, fontWeight: 500, color: C.label,
              background: C.track, borderRadius: 4, padding: '2px 8px',
            }}>{steps.length} Steps</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingRight: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {steps.map(step => (
              <ScaleRow key={step.step} prefix={prefix.trim() || 'space'} step={step} unit={unit} maxValue={maxValue} />
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
