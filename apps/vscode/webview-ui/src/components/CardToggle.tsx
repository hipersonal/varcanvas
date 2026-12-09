// CardToggle — canonical expand / collapse control for a node card.
//
// Not every card folds: a converter is a single compact row, and a composite
// with no parameters has nothing to reveal. `expandable` says which, in one
// place, and a card that cannot fold renders no control at all rather than one
// that does nothing. Appearance lives in CardToggle.css.

import type { CSSProperties } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cardToggle } from '../utils/cardCopy';
import './CardToggle.css';

export interface CardToggleProps {
  /** Whether the card has anything to fold. False renders nothing. */
  expandable?: boolean;
  expanded:    boolean;
  onToggle:    (e: React.MouseEvent) => void;
  /** What folds, for the accessible name: "parameters" gives "Expand parameters". */
  subject:     string;
  /** Icon and hit-area size in px. */
  size?:       number;
  id?:         string;
}

export function CardToggle({ expandable = true, expanded, onToggle, subject, size = 16, id }: CardToggleProps) {
  if (!expandable) { return null; }
  const Icon  = expanded ? ChevronDown : ChevronRight;
  const label = expanded ? cardToggle.collapse(subject) : cardToggle.expand(subject);
  return (
    <button
      id={id}
      type="button"
      // Expand and collapse is the card's own business: it must neither pan the
      // canvas nor count as a click on the node.
      className="card-toggle nopan nodrag"
      style={{ '--card-toggle-size': `${size}px` } as CSSProperties}
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      onClick={e => { e.stopPropagation(); onToggle(e); }}
    >
      <Icon size={size} strokeWidth={1.5} />
    </button>
  );
}
