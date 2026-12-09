// NewTokenButton — canonical "+" control for creating a new token.
//
// Purely presentational: the caller supplies the canvas-pixel width and a click
// handler. Appearance lives in NewTokenButton.css (classes, tokens, states), so
// the live canvas overlay (App.tsx's NewTokenOverlay) and static specimens (Kitchen
// Sink) render the same thing. It draws at its design size: the overlay scales it
// with a transform, like the token cards, rather than resizing pieces of it.

import type { CSSProperties } from 'react';
import './NewTokenButton.css';

export interface NewTokenButtonProps {
  /** Width in canvas px — the column's card width. */
  width:    number;
  onClick:  (e: React.MouseEvent) => void;
  /** Accessible name; says where the token will go when there is more than one button. */
  label?:   string;
  id?:      string;
  className?: string;
}

export function NewTokenButton({ width, onClick, label = 'New token', id, className }: NewTokenButtonProps) {
  return (
    <button
      id={id}
      type="button"
      className={['new-token-btn', className].filter(Boolean).join(' ')}
      style={{ '--new-token-btn-width': `${width}px` } as CSSProperties}
      aria-label={label}
      title={label}
      // The pane pans on mouse-down; the button must not start a pan.
      onMouseDown={e => e.stopPropagation()}
      onClick={onClick}
    >
      +
    </button>
  );
}
