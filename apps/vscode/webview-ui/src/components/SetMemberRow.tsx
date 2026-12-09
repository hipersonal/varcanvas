// SetMemberRow — one member of a set card: the steps of a ramp (CollectionNode),
// or the variants of one token (ModeSetNode). A swatch, the member's name, and
// its value; both are edited in place when the card allows it.
//
// A disabled member is one that is in the set but does not apply right now — the
// variant a Variants filter leaves out. It stays where it is, greyed out and read-only.
// What it looks like is the `set-member` component tokens (SetMemberRow.css), so
// any set card can disable a member without styling it itself.

import { Chip } from './Chip';
import { EditableField } from './VarCanvasNode';
import { CHECKER } from '../utils/color';
import { COLL_EXPANDED_ROW } from '../utils/columnLayout';
import './SetMemberRow.css';

/** One round colour sample. Empty (dashed ring) when the value didn't resolve. */
export function SchemeDot({ color, size = 12, title }: { color?: string; size?: number; title?: string }) {
  return (
    <div
      className="set-member__swatch"
      title={title ?? color}
      style={{
        width:        size,
        height:       size,
        borderRadius: '50%',
        flexShrink:   0,
        overflow:     'hidden',
        ...(color ? CHECKER : {}),
        border:       color
          ? 'var(--border-thickness) solid var(--node-swatch-border)'
          : 'var(--border-thickness) solid var(--node-card-border)',
      }}
    >
      {color && <div style={{ width: '100%', height: '100%', background: color }} />}
    </div>
  );
}

export interface SetMemberRowProps {
  /** The member's resolved colour, for its swatch. */
  color?: string;
  /** The member's name within the set: a ramp step (`500`), or a variant's chips (`Dark`, `≥ 768px`). */
  label: string | readonly string[];
  /** A step is plain text; a variant is chips, as on a split variant card. */
  labelKind?: 'step' | 'chip';
  /** Off for a member with no colour to show (a size, a font): the row starts at its name. */
  swatch?: boolean;
  /** Shown on hover over the name. */
  labelTitle?: string;
  value: string;
  /** Renames the member. Left out, the name is read-only. */
  onCommitLabel?: (label: string) => void;
  /** Rewrites the member's value. Left out, the value is read-only. */
  onCommitValue?: (value: string) => void;
  /** In the set, but not what the canvas shows: greyed out, and nothing on it can be edited. */
  disabled?: boolean;
  /** Says why the member is disabled. */
  disabledTitle?: string;
  /** The first row has no rule above it. */
  first?: boolean;
}

export function SetMemberRow({
  color, label, labelKind = 'step', labelTitle, swatch = true, value, onCommitLabel, onCommitValue, disabled = false, disabledTitle, first = false,
}: SetMemberRowProps) {
  const labels = typeof label === 'string' ? [label] : label;
  const text = labels.join(' ');
  const editLabel = !disabled ? onCommitLabel : undefined;
  const editValue = !disabled ? onCommitValue : undefined;
  return (
    <div
      className={['set-member', disabled && 'set-member--disabled'].filter(Boolean).join(' ')}
      aria-disabled={disabled || undefined}
      title={disabled ? disabledTitle : undefined}
      style={{ height: COLL_EXPANDED_ROW, borderTop: first ? undefined : '1px solid var(--node-card-border)' }}
    >
      {swatch && <SchemeDot color={color} title={color} />}

      <div className={`set-member__label set-member__label--${labelKind}`}>
        {labelKind === 'chip' ? (
          labels.map(l => <Chip key={l} label={l} title={labelTitle} />)
        ) : editLabel ? (
          <EditableField value={text} fontSize={10} fontWeight={600} color="var(--node-value-color)" onCommit={editLabel} />
        ) : (
          <span className="set-member__text set-member__text--label" title={labelTitle}>{text}</span>
        )}
      </div>

      <div className="set-member__value">
        {editValue ? (
          <EditableField value={value} fontSize={10} fontWeight={500} color="var(--node-value-color)" onCommit={editValue} />
        ) : (
          <span className="set-member__text set-member__text--value">{value}</span>
        )}
      </div>
    </div>
  );
}
