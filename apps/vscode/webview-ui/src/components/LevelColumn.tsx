import { TitleCol } from './TitleCol';
import { RowGroup, type TokenData } from './RowGroup';

export interface RowGroupData {
  title: string;
  tokens?: TokenData[];
  level?: 0 | 1 | 2;
}

interface Props {
  columnTitle?: string;
  groups?: RowGroupData[];
  highlight?: boolean;
  level?: 0 | 1 | 2;
}

const DEFAULT_GROUPS: RowGroupData[] = [
  { title: 'Color-Primary' },
  { title: 'Color-Secondary' },
  { title: 'Color-Danger' },
];

export function LevelColumn({ columnTitle = 'Primitives', groups = DEFAULT_GROUPS, highlight = false, level = 0 }: Props) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      minWidth: 280,
      flex: 1,
      background: 'var(--surface-workspace)',
      overflowY: 'auto',
      overflowX: 'hidden',
      borderLeft: highlight ? `2px solid var(--seed-primary)` : '1px solid var(--outline-default)',
      borderRight: '1px solid var(--outline-default)',
      transition: 'border-color 0.15s',
      padding: '0 var(--space2-4) var(--spacing-16)',
    }}>
      <TitleCol label={columnTitle} />
      {groups.map((group, i) => (
        <RowGroup key={i} title={group.title} tokens={group.tokens} level={group.level ?? level} />
      ))}
    </div>
  );
}
