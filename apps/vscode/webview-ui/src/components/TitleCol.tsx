interface Props {
  label?: string;
}

// Column header — e.g. "PRIMITIVES", "SEMANTIC", "COMPONENTS"
export function TitleCol({ label = 'Primitives' }: Props) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      width: '100%',
      height: 36,
      padding: '0 12px',
      background: 'var(--surface-workspace)',
      borderBottom: '1px solid var(--outline-default)',
      flexShrink: 0,
    }}>
      <span style={{
        fontSize: 11,
        fontWeight: 700,
        color: 'var(--text-label)',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
      }}>
        {label}
      </span>
    </div>
  );
}
