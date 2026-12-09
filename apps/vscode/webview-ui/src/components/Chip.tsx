// Chip — canonical pill label. The search bar's keyword chip and the variant chip
// on a token card are this one component; the card's has no remove button.
// Appearance lives in Chip.css.

import { X } from 'lucide-react';
import './Chip.css';

export interface ChipProps {
  label:     string;
  /** Adds the remove button. Left out, the chip is only a label. */
  onRemove?: () => void;
  title?:    string;
  className?: string;
}

export function Chip({ label, onRemove, title, className }: ChipProps) {
  return (
    <span
      className={['chip', onRemove && 'chip--removable', className].filter(Boolean).join(' ')}
      title={title}
    >
      {label}
      {onRemove && (
        <button
          type="button"
          className="chip__remove"
          title={`Remove "${label}"`}
          onClick={onRemove}
        >
          <X size={9} strokeWidth={2} />
        </button>
      )}
    </span>
  );
}
