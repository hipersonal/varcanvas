import { useCallback, useMemo, useState } from 'react';
import { commitChips, popChip, removeChip, searchTerms } from './tokenSearch';

/**
 * The search field's state: the text being typed, and the chips committed from
 * it. Hand `field` to `<SearchField>` and `terms` to the filter. The rules are
 * `tokenSearch.ts`; the Figma plugin uses this, and the VS Code app keeps the
 * same state inline because other things read it.
 */
export function useChipSearch() {
  const [query, setQuery] = useState('');
  const [chips, setChips] = useState<string[]>([]);

  const onChange = useCallback((q: string) => {
    setQuery(commitChips([], q).text);
    if (q.includes(',')) { setChips(prev => commitChips(prev, q).chips); }
  }, []);
  const onRemoveChip = useCallback((chip: string) => setChips(prev => removeChip(prev, chip)), []);
  const onPopChip = useCallback(() => setChips(prev => popChip(prev)), []);
  const onClearChips = useCallback(() => setChips([]), []);
  const terms = useMemo(() => searchTerms(chips), [chips]);

  return { field: { query, onChange, chips, onRemoveChip, onPopChip, onClearChips }, terms };
}
