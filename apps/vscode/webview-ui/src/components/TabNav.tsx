export type Tab = 'Primitives' | 'Semantic' | 'Components';

export const TABS: Tab[] = ['Primitives', 'Semantic', 'Components'];

interface Props {
  id?: string;
  active: Tab;
  onChange: (tab: Tab) => void;
}

export function TabNav({ id, active, onChange }: Props) {
  return (
    <nav id={id} style={{
      display: 'flex',
      flexDirection: 'row',
      gap: 0,
      height: '100%',
      alignItems: 'stretch',
    }}>
      {TABS.map((tab) => {
        const isActive = tab === active;
        return (
          <button
            key={tab}
            onClick={() => onChange(tab)}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '0 20px',
              background: 'none',
              border: 'none',
              borderBottom: isActive ? '2px solid var(--seed-primary)' : '2px solid transparent',
              cursor: 'pointer',
              fontFamily: 'Inter, sans-serif',
              fontSize: 13,
              fontWeight: isActive ? 600 : 400,
              color: isActive ? 'var(--seed-primary)' : 'var(--header-text-muted)',
              whiteSpace: 'nowrap',
              transition: 'color 0.15s, border-color 0.15s',
            }}
          >
            {tab}
          </button>
        );
      })}
    </nav>
  );
}
