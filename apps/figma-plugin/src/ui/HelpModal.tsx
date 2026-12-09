import { Button } from '@varcanvas/ui/components/Button';
import { Modal } from '@varcanvas/ui/components/Modal';
import { pluginCopy } from './copy';

export interface HelpModalProps {
  open:    boolean;
  onClose: () => void;
  theme:   'light' | 'dark';
}

/** The header's ? button: the gestures the canvas has that nothing on screen says. */
export function HelpModal({ open, onClose, theme }: HelpModalProps) {
  return (
    <Modal
      title={pluginCopy.helpTitle} open={open} onClose={onClose} theme={theme}
      footer={<Button variant="primary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>{pluginCopy.helpClose}</Button>}
    >
      <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space2-16)', fontSize: 12, color: 'var(--text-secondary)' }}>
        {pluginCopy.help.map(([term, text]) => (
          <div key={term}>
            <dt style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{term}</dt>
            <dd style={{ margin: 0 }}>{text}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
