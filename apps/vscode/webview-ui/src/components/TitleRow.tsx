interface Props {
  label?: string;
}

// Group header inside a column — e.g. "brand-colors", "action-tokens"
export function TitleRow({ label = 'group' }: Props) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      width: '100%',
      height: 28,
      padding: '0 var(--spacing-8)',
      background: 'transparent',
      flexShrink: 0,
    }}>
      <span style={{
        fontSize: 11,
        fontWeight: 500,
        color: 'var(--text-group)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}>
        {label}
      </span>
    </div>
  );
}
