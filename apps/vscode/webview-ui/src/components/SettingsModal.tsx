import { useState } from 'react';
import { Modal, ModalFooter } from './Modal';
import { modeSetCopy } from '../utils/modeSetCopy';
import { settingsCopy } from '../utils/settingsCopy';
import { MAX_ZOOM_MAX, MAX_ZOOM_MIN, MAX_ZOOM_STEP } from '../utils/zoomSetting';

interface RangeSetting {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  theme?: 'light' | 'dark';
  /** In percent. */
  maxZoom: number;
  onMaxZoomChange: (percent: number) => void;
  /** VAR-31: how hard a drag must pull sideways to re-tier a token. Only the VS Code app drags tokens between tiers. */
  snap?: RangeSetting;
  /** Show a token's variants as one card. Only the VS Code app has variants to group. */
  groupModes?: { checked: boolean; onChange: (checked: boolean) => void };
}

const labelStyle = { fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' } as const;
const hintStyle = { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-secondary)' } as const;

/**
 * A number with a slider and a field, applied as it changes. What is typed is kept as typed until
 * the field is left (or Enter), so a value can be built up digit by digit: it applies at once
 * while it is within the limits, and is brought inside them when the person is done.
 */
function RangeField({ id, label, ariaLabel, unit, hint, step, value, min, max, onChange }: {
  id: string; label: string; ariaLabel: string; unit: string; hint: string; step: number;
} & RangeSetting) {
  const [draft, setDraft] = useState<string | null>(null);
  const asNumber = (text: string) => (text.trim() === '' ? NaN : Number(text));
  const settle = () => {
    if (draft === null) { return; }
    const n = asNumber(draft);
    if (Number.isFinite(n)) { onChange(Math.min(max, Math.max(min, Math.round(n)))); }
    setDraft(null);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-8)' }}>
      <label htmlFor={id} style={labelStyle}>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)' }}>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => { setDraft(null); onChange(Number(e.target.value)); }}
          style={{ flex: 1, accentColor: 'var(--seed-primary)' }}
        />
        <input
          type="number"
          aria-label={ariaLabel}
          min={min}
          max={max}
          value={draft ?? value}
          onChange={e => {
            setDraft(e.target.value);
            const n = asNumber(e.target.value);
            if (Number.isFinite(n) && n >= min && n <= max) { onChange(n); }
          }}
          onBlur={settle}
          onKeyDown={e => { if (e.key === 'Enter') { settle(); } }}
          style={{
            width:        64,
            padding:      '4px 6px',
            fontFamily:   "'JetBrains Mono', monospace",
            fontSize:     12,
            color:        'var(--text-primary)',
            background:   'var(--surface-workspace)',
            border:       '1px solid var(--outline-default)',
            borderRadius: 4,
          }}
        />
        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{unit}</span>
      </div>
      <p style={hintStyle}>{hint}</p>
    </div>
  );
}

const sectionBreak = {
  display: 'flex', flexDirection: 'column', gap: 'var(--spacing-8)',
  marginTop: 'var(--spacing-13)', paddingTop: 'var(--spacing-13)', borderTop: '1px solid var(--outline-default)',
} as const;

/** The Settings panel of the VS Code app and of the Figma plugin: one component, the settings each app has. */
export function SettingsModal({ open, onClose, theme, maxZoom, onMaxZoomChange, snap, groupModes }: Props) {
  return (
    <Modal
      title={settingsCopy.title}
      open={open}
      onClose={onClose}
      {...(theme ? { theme } : {})}
      footer={<ModalFooter onCancel={onClose} onConfirm={onClose} />}
    >
      <RangeField
        id="setting-max-zoom"
        label={settingsCopy.maxZoom.label}
        ariaLabel={settingsCopy.maxZoom.ariaLabel}
        unit={settingsCopy.maxZoom.unit}
        hint={settingsCopy.maxZoom.hint}
        step={MAX_ZOOM_STEP}
        value={maxZoom}
        min={MAX_ZOOM_MIN}
        max={MAX_ZOOM_MAX}
        onChange={onMaxZoomChange}
      />

      {snap && (
        <div style={sectionBreak}>
          <RangeField
            id="setting-xdrag-snap"
            label={settingsCopy.snap.label}
            ariaLabel={settingsCopy.snap.ariaLabel}
            unit={settingsCopy.snap.unit}
            hint={settingsCopy.snap.hint}
            step={10}
            {...snap}
          />
        </div>
      )}

      {groupModes && (
        <div style={sectionBreak}>
          <label
            htmlFor="setting-group-modes"
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)', ...labelStyle, cursor: 'pointer' }}
          >
            <input
              id="setting-group-modes"
              type="checkbox"
              checked={groupModes.checked}
              onChange={e => groupModes.onChange(e.target.checked)}
              style={{ margin: 0, accentColor: 'var(--seed-primary)' }}
            />
            {modeSetCopy.setting}
          </label>
          <p style={hintStyle}>{modeSetCopy.settingHint}</p>
        </div>
      )}
    </Modal>
  );
}
