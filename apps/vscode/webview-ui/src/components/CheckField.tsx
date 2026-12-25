interface Props {
  id: string;
  label: string;
  /** What it does, under the label. */
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** A checkbox with its explanation: a choice in Preferences, or at the foot of the setup dialog. */
export function CheckField({ id, label, hint, checked, onChange }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-8)' }}>
      <label
        htmlFor={id}
        style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          aria-describedby={`${id}-hint`}
          onChange={e => onChange(e.target.checked)}
          style={{ margin: 0, accentColor: 'var(--seed-primary)' }}
        />
        {label}
      </label>
      <p id={`${id}-hint`} style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-secondary)' }}>{hint}</p>
    </div>
  );
}
