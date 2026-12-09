import { CornerDownRight } from 'lucide-react';
import { Chip } from './Chip';
import './CategoryFilter.css';

interface Props {
  id?:       string;
  label:     string;
  /** Tooltip; the label when there is none. */
  title?:    string;
  icon?:     React.ReactNode;
  /** A child row draws the elbow that ties it to the category above. */
  child?:    boolean;
  active?:   boolean;
  /** Shown, but nothing can be filtered on it yet. */
  disabled?: boolean;
  /** `additive` is Cmd/Ctrl held: the click adds to the filter instead of replacing it. */
  onClick?:  (additive: boolean) => void;
  /** How many there are in it, as a badge at the end of the row. Left out, no badge. */
  count?:    number;
  /** The collapsed sidebar: only the icon and the count, the label left to the tooltip. */
  compact?:  boolean;
}

/**
 * One row of the sidebar's category tree (Figma nav-filters). The sibling of
 * SidebarBtn for a list that nests: always inline, so a label can sit beside
 * its elbow and icon.
 */
export function CategoryFilter({ id, label, title, icon, child = false, active = false, disabled = false, onClick, count, compact = false }: Props) {
  return (
    <button
      id={id}
      type="button"
      aria-pressed={active}
      aria-disabled={disabled || undefined}
      aria-label={compact ? label : undefined}
      title={compact && count !== undefined ? `${label} (${count})` : (title ?? label)}
      onClick={disabled ? undefined : (e) => onClick?.(e.metaKey || e.ctrlKey)}
      className={[
        'category-filter',
        active && 'category-filter--active',
        disabled && 'category-filter--disabled',
        compact && 'category-filter--compact',
      ].filter(Boolean).join(' ')}
    >
      {child && <CornerDownRight className="category-filter__elbow" size={16} strokeWidth={1.5} aria-hidden="true" />}
      <span className="category-filter__icon">{icon}</span>
      <span className="category-filter__label">{label}</span>
      {count !== undefined && <Chip label={String(count)} className="category-filter__count" />}
    </button>
  );
}
