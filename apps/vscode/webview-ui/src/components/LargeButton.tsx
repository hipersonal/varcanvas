// LargeButton — Figma node 472:7084
// Variants: Default | Active | Disabled
// Structure: badge, title, description, optional leading icon

import './LargeButton.css';

interface Props {
  badge:        React.ReactNode;
  title:        string;
  description:  string;
  icon?:        React.ReactNode;
  selected?:    boolean;
  disabled?:    boolean;
  onClick?:     () => void;
  className?:   string;
}

export function LargeButton({
  badge,
  title,
  description,
  icon,
  selected = false,
  disabled = false,
  onClick,
  className,
}: Props) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`large-button${selected ? ' large-button--selected' : ''}${className ? ` ${className}` : ''}`}
    >
      <span className="large-button__badge">{badge}</span>
      <span className="large-button__body">
        {icon && <span className="large-button__icon">{icon}</span>}
        <span className="large-button__title">{title}</span>
        <span className="large-button__description">{description}</span>
      </span>
    </button>
  );
}
