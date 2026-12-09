import { useEffect, useState } from 'react';
import { Modal, ModalFooter } from '@varcanvas/ui/components/Modal';
import { pluginCopy } from './copy';

/** Where the variable may go: one of the file's collections, by name. */
export interface NewVariableModalProps {
  open:        boolean;
  onClose:     () => void;
  onCreate:    (name: string, value: string, collection: string | undefined) => void;
  collections: readonly string[];
  /** The collection to start on: the column the button was pressed in. The first one when left out. */
  collection?: string;
  theme:       'light' | 'dark';
}

const FIELD: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: 'var(--space2-8)',
  border: '1px solid var(--outline-default)', borderRadius: 'var(--roundness-default)',
  background: 'var(--surface-workspace)', color: 'var(--text-primary)',
  fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
};
const LABEL: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)',
  fontSize: 11, color: 'var(--text-secondary)',
};

/**
 * A variable needs a name and a value before it is written (the VS Code canvas asks
 * for them on the new card; here there is no column to put a card in). Nothing is
 * created until both are given.
 */
export function NewVariableModal({ open, onClose, onCreate, collections, collection: initial, theme }: NewVariableModalProps) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [collection, setCollection] = useState<string | undefined>(undefined);

  useEffect(() => { if (open) { setName(''); setValue(''); setCollection(initial && collections.includes(initial) ? initial : collections[0]); } }, [open, collections, initial]);

  const ready = name.trim() !== '' && value.trim() !== '';
  const submit = () => { if (ready) { onCreate(name.trim(), value.trim(), collection); } };

  return (
    <Modal
      title={pluginCopy.newTitle} open={open} onClose={onClose} theme={theme}
      footer={<ModalFooter onCancel={onClose} onConfirm={submit} confirmLabel={pluginCopy.create} />}
    >
      <form onSubmit={e => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space2-16)' }}>
        <label style={LABEL}>
          {pluginCopy.nameLabel}
          <input autoFocus style={FIELD} value={name} placeholder={pluginCopy.namePlaceholder} onChange={e => setName(e.target.value)} />
        </label>
        <label style={LABEL}>
          {pluginCopy.valueLabel}
          <input style={FIELD} value={value} placeholder={pluginCopy.valuePlaceholder} onChange={e => setValue(e.target.value)} />
        </label>
        {collections.length > 1 && (
          <label style={LABEL}>
            {pluginCopy.collectionLabel}
            <select style={FIELD} value={collection} onChange={e => setCollection(e.target.value)}>
              {collections.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}
        {/* Enter in a field submits; the button is the Modal footer's. */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
