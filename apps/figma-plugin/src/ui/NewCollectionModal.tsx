import { useEffect, useState } from 'react';
import { Modal, ModalFooter } from '@varcanvas/ui/components/Modal';
import { pluginCopy } from './copy';

export interface NewCollectionModalProps {
  open:     boolean;
  onClose:  () => void;
  onCreate: (name: string) => void;
  theme:    'light' | 'dark';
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

/** A collection needs a name before it is written; nothing is created until one is given. */
export function NewCollectionModal({ open, onClose, onCreate, theme }: NewCollectionModalProps) {
  const [name, setName] = useState('');
  useEffect(() => { if (open) { setName(''); } }, [open]);

  const ready = name.trim() !== '';
  const submit = () => { if (ready) { onCreate(name.trim()); } };

  return (
    <Modal
      title={pluginCopy.newCollectionTitle} open={open} onClose={onClose} theme={theme}
      footer={<ModalFooter onCancel={onClose} onConfirm={submit} confirmLabel={pluginCopy.create} />}
    >
      <form onSubmit={e => { e.preventDefault(); submit(); }}>
        <label style={LABEL}>
          {pluginCopy.collectionNameLabel}
          <input autoFocus style={FIELD} value={name} placeholder={pluginCopy.collectionNamePlaceholder} onChange={e => setName(e.target.value)} />
        </label>
        {/* Enter in the field submits; the button is the Modal footer's. */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
