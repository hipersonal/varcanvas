// StartupModal — Figma node 478:7054 ("Modal - startup"), first-run Project's source of truth picker (TOK-59)
// Body slot mirrors `start-dialog-content` (Figma 489:11134 / 478:7053): four `large-button` options.

import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { CheckField } from './CheckField';
import { LargeButton } from './LargeButton';
import { preferencesCopy } from '../utils/preferencesCopy';

export type SourceOfTruth = 'scratch' | 'css' | 'json' | 'scss';

interface Option {
  id:           SourceOfTruth;
  badge:        string;
  title:        string;
  description:  string;
  disabled?:    boolean;
}

const OPTIONS: Option[] = [
  {
    id:          'scratch',
    badge:       '☆',
    title:       'New, from scratch (Native / Vanilla CSS)',
    description: 'Straight CSS token set, one file. Point to an empty CSS file to start building your Design System.',
  },
  {
    id:          'css',
    badge:       'CSS',
    title:       'Native / Vanilla CSS',
    description: 'Straight CSS token set with no compilation necessary, one or more files. var(anvas will detect it as needed and save changes straight to it. Your version history depends solely on git.',
  },
  {
    id:          'json',
    badge:       'JSON',
    title:       'Pre-built JSON',
    description: 'Your source of truth is a set of JSON files that get compiled to CSS. Any changes made in var(anvas temporarily modify your CSS for preview, and only write back to your JSON source of truth when you commit your changes.',
  },
  {
    id:          'scss',
    badge:       'xCSS',
    title:       'SASS / SCSS / LESS',
    description: "Currently not supported. It might be fading out in the future so we'll see if there's demand for it",
    disabled:    true,
  },
];

interface Props {
  open:      boolean;
  onClose:   () => void;
  /** The choices as they stand, changed or not. */
  onSubmit:  (source: SourceOfTruth, stealth: boolean) => void;
  theme?:    'light' | 'dark';
  /**
   * The project's saved source of truth. Absent on the very first run (the
   * modal then introduces itself as first-run setup); present afterwards,
   * when the same modal is re-opened from the header as project setup with
   * the saved choice pre-selected.
   */
  currentSource?: SourceOfTruth | null;
  /** Whether stealth mode is on for the project; it is also in Preferences. */
  currentStealth?: boolean;
}

export function StartupModal({ open, onClose, onSubmit, theme, currentSource, currentStealth = false }: Props) {
  const isFirstRun = !currentSource;
  const [selected, setSelected] = useState<SourceOfTruth | null>(currentSource ?? null);
  const [stealth, setStealth] = useState(currentStealth);

  // Re-sync the pre-selection whenever the modal re-opens, so re-entering
  // project setup always starts from what is actually saved.
  useEffect(() => {
    if (open) { setSelected(currentSource ?? null); setStealth(currentStealth); }
  }, [open, currentSource, currentStealth]);

  const unchanged = selected === currentSource && stealth === currentStealth;

  return (
    <Modal
      title={isFirstRun ? 'First-run setup: Source of Truth' : 'Project setup: Source of Truth'}
      open={open}
      onClose={onClose}
      theme={theme}
      width={690}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}
            style={{ padding: '0 var(--spacing-16)' }}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!selected || unchanged}
            onClick={() => selected && onSubmit(selected, stealth)}
            style={{ padding: '0 var(--spacing-16)' }}>
            {isFirstRun ? 'Submit' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-16)' }}>
        <p style={{ margin: 0 }}>
          {isFirstRun
            ? 'var(anvas can adapt to your workflow, but first we need to know what is your Source of Truth, whether your tokens are compiled from a single Source of Truth or not.'
            : 'This project writes tokens back to the source of truth selected below. Change it if the project has moved to a different workflow.'}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-8)' }}>
          {OPTIONS.map(option => (
            <LargeButton
              key={option.id}
              badge={option.badge}
              title={option.title}
              description={option.description}
              disabled={option.disabled}
              selected={selected === option.id}
              onClick={() => setSelected(option.id)}
            />
          ))}
        </div>

        <div style={{ paddingTop: 'var(--spacing-16)', borderTop: '1px solid var(--outline-default)' }}>
          <CheckField
            id="setup-stealth"
            label={preferencesCopy.stealth.label}
            hint={preferencesCopy.stealth.hint}
            checked={stealth}
            onChange={setStealth}
          />
        </div>
      </div>
    </Modal>
  );
}
