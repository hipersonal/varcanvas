/* LayoutSwitch — two-way switch between column-based and free-form canvas layout.
   Figma: the `threeway-switch` component (342:9035) with its icons swapped to
   Icon/column and Icon/free-form, showing two options. The knob sits under the
   selected option. */

import { ColumnsIcon, FreeFormIcon } from './ToolbarIcons';
import './LayoutSwitch.css';

export type LayoutMode = 'column' | 'free';

interface Props {
  id?: string;
  value: LayoutMode;
  onChange?: (mode: LayoutMode) => void;
  disabled?: boolean;
  /** Tooltip for the whole switch (also shown while disabled). */
  title?: string;
}

const OPTIONS: { mode: LayoutMode; label: string; icon: React.ReactNode }[] = [
  { mode: 'column', label: 'Column layout',    icon: <ColumnsIcon /> },
  { mode: 'free',   label: 'Free-form layout', icon: <FreeFormIcon /> },
];

export function LayoutSwitch({ id, value, onChange, disabled = false, title }: Props) {
  return (
    <div
      id={id}
      className={`layout-switch${disabled ? ' layout-switch--disabled' : ''}`}
      role="group"
      aria-label="Canvas layout"
      title={title}
      data-value={value}
    >
      <span className="layout-switch__knob" aria-hidden="true" />
      {OPTIONS.map(o => (
        <button
          key={o.mode}
          type="button"
          className="layout-switch__option"
          aria-label={o.label}
          aria-pressed={value === o.mode}
          disabled={disabled}
          onClick={() => onChange?.(o.mode)}
        >
          {o.icon}
        </button>
      ))}
    </div>
  );
}
