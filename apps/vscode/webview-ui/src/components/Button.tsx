/* Button — Figma node 42:126
   Type:   primary | secondary | link
   State:  default | active (:hover, :active) | pressed (toggled on) | disabled
   Slots:  leadingIcon (Show Icon), children (Show Label), trailingIcon (Show Icon 2)

   `pressed` is a persistent toggle (aria-pressed), unlike :active which only lasts
   while the pointer is down. Only the secondary type styles it so far. */

import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'link';

interface Props {
  id?:            string;
  children?:      React.ReactNode;
  variant?:       ButtonVariant;
  disabled?:      boolean;
  /** Toggle state. Leave undefined for a plain (non-toggle) button. */
  pressed?:       boolean;
  leadingIcon?:   React.ReactNode;
  trailingIcon?:  React.ReactNode;
  onClick?:       (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?:          'button' | 'submit' | 'reset';
  title?:         string;
  /** Required for icon-only buttons, which have no visible label. */
  ariaLabel?:     string;
  style?:         React.CSSProperties;
}

export function Button({
  id,
  children,
  variant   = 'secondary',
  disabled  = false,
  pressed,
  leadingIcon,
  trailingIcon,
  onClick,
  type      = 'button',
  title,
  ariaLabel,
  style,
}: Props) {
  const iconOnly = !children && !!(leadingIcon || trailingIcon);

  return (
    <button
      id={id}
      type={type}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={`btn btn--${variant}${iconOnly ? ' btn--icon-only' : ''}`}
      style={style}
    >
      {leadingIcon && <span className="btn__icon">{leadingIcon}</span>}
      {children}
      {trailingIcon && <span className="btn__icon">{trailingIcon}</span>}
    </button>
  );
}
