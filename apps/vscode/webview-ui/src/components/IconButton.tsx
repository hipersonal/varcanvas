import './IconButton.css';

interface Props {
  id?: string;
  icon: React.ReactNode;
  ariaLabel: string;
  /** Tooltip, when it should say more than the accessible name. */
  title?: string;
  onClick?: () => void;
  active?: boolean;
  /** For a context that restyles it (a row's hover actions). */
  className?: string;
}

export function IconButton({ id, icon, ariaLabel, title, onClick, active = false, className }: Props) {
  return (
    <button
      id={id}
      type="button"
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      onClick={onClick}
      className={['icon-btn', active && 'icon-btn--active', className].filter(Boolean).join(' ')}
    >
      {icon}
    </button>
  );
}
