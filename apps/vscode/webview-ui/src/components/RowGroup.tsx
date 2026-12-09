import { TitleRow } from './TitleRow';
import { TokenNode } from './TokenNode';
import { PreviewPanel } from './PreviewPanel';

export interface TokenData {
  name: string;
  value: string;
  sampleColor?: string;
  refName?: string;     // first var() reference, displayed as "→ refName"
  level?: 0 | 1 | 2;
}

interface Props {
  title?: string;
  tokens?: TokenData[];
  level?: 0 | 1 | 2;   // inherited from LevelColumn, overridden per-token if set
}

const DEFAULT_TOKENS: TokenData[] = [
  { name: '--token-name', value: '#cccccc', sampleColor: '#cccccc', level: 0 },
  { name: '--token-name', value: '#cccccc', sampleColor: '#cccccc', level: 0 },
];

export function RowGroup({ title = 'group', tokens = DEFAULT_TOKENS, level = 0 }: Props) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      background: 'transparent',
      width: '100%',
      marginBottom: 'var(--spacing-16)',
    }}>
      <TitleRow label={title} />

      {/* Cards need horizontal padding so the -5px protruding connectors stay inside the column */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-8)', padding: '0 var(--spacing-8)' }}>
        {tokens.map((token, i) => (
          <TokenNode
            key={i}
            name={token.name}
            value={token.value}
            sampleColor={token.sampleColor}
            refName={token.refName}
            level={token.level ?? level}
          />
        ))}
      </div>

      {/* Preview panel — Component column only */}
      {level === 2 && (
        <PreviewPanel groupTitle={title} tokens={tokens} />
      )}
    </div>
  );
}
