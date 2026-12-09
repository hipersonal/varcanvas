import { Circle } from 'lucide-react';
import './SidebarBtn.css';

/** Sidebar width at which category buttons switch from stacked to inline layout. */
export const SIDEBAR_BTN_INLINE_BREAKPOINT = 130;

export type SidebarBtnLayout = 'stacked' | 'inline';

interface Props {
  id?: string;
  label?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  layout?: SidebarBtnLayout;
}

export function SidebarBtn({
  id,
  label = 'Text',
  icon,
  onClick,
  active = false,
  layout = 'stacked',
}: Props) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className={[
        'sidebar-btn',
        layout === 'inline' ? 'sidebar-btn--inline' : 'sidebar-btn--stacked',
        active && 'sidebar-btn--active',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="sidebar-btn__icon">
        {icon ?? <Circle size={14} fill="currentColor" strokeWidth={0} />}
      </div>
      <div className="sidebar-btn__label-wrap">
        <span className="sidebar-btn__label">{label}</span>
      </div>
    </button>
  );
}
