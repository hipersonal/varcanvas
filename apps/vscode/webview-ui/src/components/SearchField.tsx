import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Chip } from './Chip';
import { searchCopy } from '../utils/searchCopy';

// SearchField: the canvas's keyword search. The header of the VS Code app and
// of the Figma plugin are both this one component, and both filter with
// `utils/tokenSearch.ts`. A comma, Enter or leaving the field commits the text as a
// keyword chip, and only chips filter (VAR-200).

export interface SearchFieldProps {
  /** The text being typed; it filters nothing until committed. */
  query: string;
  /** Called with the new text; a comma in it commits the text before it as chips. */
  onChange: (query: string) => void;
  /** Committed keywords. A card stays when it matches ANY of them. */
  chips?: string[];
  onRemoveChip?: (chip: string) => void;
  /** Backspace on an empty input pops the last chip. */
  onPopChip?: () => void;
  /** Drops every committed keyword at once; the clear button is drawn only when this is given and there are chips. */
  onClearChips?: () => void;
  id?: string;
}

export function SearchField({ query, onChange, chips = [], onRemoveChip, onPopChip, onClearChips, id = 'ta-header-search' }: SearchFieldProps) {
  // VAR-200: the field shows a focus state, like the canvas's selected outline.
  const [focused, setFocused] = useState(false);
  return (
    <div id={id} style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      background: 'var(--header-search-bg)',
      border: `1px solid ${focused ? 'var(--outline-selected)' : 'var(--outline-default)'}`,
      borderRadius: 4,
      padding: 'var(--space2-4) 10px',
      height: 28,
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
    }}>
      <Search size={13} strokeWidth={'var(--border-thickness)'} color="var(--icon-secondary)" />

      {chips.map(chip => (
        <Chip key={chip} label={chip} onRemove={() => onRemoveChip?.(chip)} />
      ))}

      <input
        id="filter-keyw-input"
        type="text"
        aria-label={searchCopy.placeholder}
        placeholder={chips.length > 0 ? searchCopy.placeholderChips : searchCopy.placeholder}
        value={query}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (query.trim()) { onChange(query + ','); }   // commit via the comma path
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' && query.trim()) {
            onChange(query + ',');   // commit via the comma path
          } else if (e.key === 'Backspace' && query === '' && chips.length > 0) {
            onPopChip?.();
          }
        }}
        style={{
          border: 'none',
          background: 'transparent',
          outline: 'none',
          fontFamily: 'Inter, sans-serif',
          fontSize: 12,
          color: 'var(--header-text)',
          width: '100%',
          flex: 1,
          minWidth: 60,
        }}
      />

      {onClearChips && chips.length > 0 && (
        <button
          type="button"
          title={searchCopy.clearChips}
          aria-label={searchCopy.clearChips}
          // Keep focus in the input: a blur would commit the text being typed as one more chip.
          onMouseDown={e => e.preventDefault()}
          onClick={onClearChips}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 18, height: 18, flexShrink: 0, padding: 0,
            background: 'none', border: 'none', borderRadius: 3, cursor: 'pointer',
            color: 'var(--icon-secondary)',
          }}
        >
          <X size={13} strokeWidth={'var(--border-thickness)'} />
        </button>
      )}
    </div>
  );
}
