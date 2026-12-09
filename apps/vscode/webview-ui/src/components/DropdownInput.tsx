// DropdownInput — anchored dropdown.
//
// Now a thin wrapper over the canonical <Menu> primitive (TOK-24).
// All portal/positioning/close logic lives in Menu.tsx; this file only
// maps the group/option data model to MenuItem[] and preserves the
// "selected item gets a check + active-bg" visual.

import { Menu } from './Menu';
import type { MenuSection } from './Menu';

// ── Types (re-exported so existing consumers don't need to change) ─────────

export interface DropdownOption {
  value: string;
  label: string;
}

export interface DropdownGroup {
  header: string;
  options: DropdownOption[];
}

interface Props {
  open:     boolean;
  anchorEl: HTMLElement | null;
  value:    string;
  groups:   DropdownGroup[];
  onSelect: (value: string) => void;
  onClose:  () => void;
  theme?:   'light' | 'dark';
}

// ── DropdownInput ──────────────────────────────────────────────────────────

export function DropdownInput({
  open, anchorEl, value, groups, onSelect, onClose, theme = 'light',
}: Props) {
  const sections: MenuSection[] = groups.map(g => ({
    header: g.header,
    items:  g.options.map(opt => ({
      label:    opt.label,
      selected: opt.value === value,
      onClick:  () => onSelect(opt.value),
    })),
  }));

  return (
    <Menu
      open={open}
      anchorEl={anchorEl}
      sections={sections}
      onClose={onClose}
      theme={theme}
      minWidth={160}
    />
  );
}
