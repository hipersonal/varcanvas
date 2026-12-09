import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';

// ── Types ──────────────────────────────────────────────────────────────────

export interface MenuItem {
  /** Optional stable identifier (e.g. for tests) — not used for rendering. */
  id?:       string;
  label:     string;
  /** Optional secondary line rendered under the label (wraps). */
  description?: string;
  /** Leading icon (left of label). */
  icon?:     ReactNode;
  /** Keyboard shortcut label rendered on the right (e.g. "⌘K"). */
  shortcut?: string;
  /** Renders a trailing checkmark + active-bg tint — used for selected items in dropdowns. */
  selected?: boolean;
  disabled?: boolean;
  /** Destructive-action tint (red text). */
  danger?:   boolean;
  /** Nested items shown in a flyout panel on hover — mutually exclusive with onClick. */
  submenu?:  MenuItem[];
  onClick?:  () => void;
}

export interface MenuSection {
  items:   MenuItem[];
  /** Optional section header (uppercase label above items). */
  header?: string;
}

interface MenuProps {
  open:       boolean;
  sections:   MenuSection[];
  onClose:    () => void;
  /** Fixed cursor position for context menus. Takes precedence over anchorEl. */
  position?:  { x: number; y: number };
  /** DOM element to anchor to (positions the panel below it). */
  anchorEl?:  HTMLElement | null;
  theme?:     'light' | 'dark';
  minWidth?:  number;
  /**
   * Don't let a click on the menu take focus from whatever has it. A menu that
   * acts on a text field (Cut, Copy, Paste) needs the field to keep its caret and
   * selection, and an in-line field commits when it loses focus.
   */
  keepFocus?: boolean;
}

// ── Theme tokens ───────────────────────────────────────────────────────────

const TOKENS = {
  light: {
    bg:          '#ffffff',
    border:      '1px solid #a2a8b2',
    shadow:      '0 4px 16px rgba(64, 71, 81, 0.18)',
    headerColor: 'rgba(42, 46, 51, 0.45)',
    itemColor:   '#111827',
    dangerColor: '#dc2626',
    hoverBg:     '#f3f4fa',
    activeBg:    '#eff5ff',
    checkColor:  '#1683ff',
    disabledOp:  0.38,
    divider:     '#e5e7eb',
    shortcutClr: 'rgba(42, 46, 51, 0.4)',
  },
  dark: {
    bg:          '#1e252c',
    border:      '1px solid #3b424d',
    shadow:      '0 4px 16px rgba(0, 0, 0, 0.45)',
    headerColor: 'rgba(226, 232, 240, 0.40)',
    itemColor:   '#e2e8f0',
    dangerColor: '#f87171',
    hoverBg:     '#252d36',
    activeBg:    '#1a2d4a',
    checkColor:  '#73b5ff',
    disabledOp:  0.32,
    divider:     '#2a3340',
    shortcutClr: 'rgba(226, 232, 240, 0.38)',
  },
} as const;

type ThemeTokens = typeof TOKENS[keyof typeof TOKENS];

// ── Item row (shared by the top-level panel and submenu flyouts) ───────────

function MenuItemRow({
  item, t, onActivate, onSubmenuEnter, onSubmenuLeave, submenuOpen,
}: {
  item: MenuItem;
  t: ThemeTokens;
  onActivate: (item: MenuItem) => void;
  onSubmenuEnter?: (el: HTMLElement) => void;
  onSubmenuLeave?: () => void;
  submenuOpen?: boolean;
}) {
  const hasSubmenu = !!item.submenu && item.submenu.length > 0;

  return (
    <button
      disabled={item.disabled}
      onClick={e => {
        if (item.disabled) return;
        if (hasSubmenu) { onSubmenuEnter?.(e.currentTarget); return; }
        onActivate(item);
      }}
      style={{
        display:        'flex',
        alignItems:     item.description ? 'flex-start' : 'center',
        justifyContent: 'space-between',
        gap:            8,
        width:          '100%',
        padding:        item.description ? '8px 12px' : '6px 12px',
        background:     (item.selected || submenuOpen) ? t.activeBg : 'transparent',
        border:         'none',
        cursor:         item.disabled ? 'default' : 'pointer',
        fontSize:       13,
        fontFamily:     'Inter, sans-serif',
        color:          item.danger ? t.dangerColor : t.itemColor,
        textAlign:      'left' as const,
        opacity:        item.disabled ? t.disabledOp : 1,
        transition:     'background 0.08s',
      }}
      onMouseEnter={e => {
        if (!item.disabled)
          e.currentTarget.style.background = (item.selected || hasSubmenu) ? t.activeBg : t.hoverBg;
        if (hasSubmenu) onSubmenuEnter?.(e.currentTarget);
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = (item.selected || submenuOpen) ? t.activeBg : 'transparent';
        if (hasSubmenu) onSubmenuLeave?.();
      }}
    >
      {/* Left side: icon + label (+ optional description) */}
      <span style={{ display: 'flex', alignItems: item.description ? 'flex-start' : 'center', gap: 8, minWidth: 0, flex: 1 }}>
        {item.icon && (
          <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0, opacity: 0.75, marginTop: item.description ? 1 : 0 }}>
            {item.icon}
          </span>
        )}
        {item.description ? (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500 }}>
              {item.label}
            </span>
            <span style={{ fontSize: 11, lineHeight: 1.4, color: t.shortcutClr, whiteSpace: 'normal' }}>
              {item.description}
            </span>
          </span>
        ) : (
          <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {item.label}
          </span>
        )}
      </span>

      {/* Right side: shortcut text, selected checkmark, or submenu chevron */}
      {item.shortcut && !hasSubmenu && (
        <span style={{ fontSize: 11, color: t.shortcutClr, flexShrink: 0 }}>
          {item.shortcut}
        </span>
      )}
      {item.selected && !item.shortcut && !hasSubmenu && (
        <Check
          size={12}
          strokeWidth={2.5}
          color={t.checkColor}
          style={{ flexShrink: 0 }}
        />
      )}
      {hasSubmenu && (
        <ChevronRight
          size={13}
          strokeWidth={2}
          color={t.shortcutClr}
          style={{ flexShrink: 0 }}
        />
      )}
    </button>
  );
}

// ── Submenu flyout panel ─────────────────────────────────────────────────

function SubmenuPanel({
  panelRef, items, anchorRect, t, minWidth, onActivate, onMouseEnter, onMouseLeave,
}: {
  panelRef: { current: HTMLDivElement | null };
  items: MenuItem[];
  anchorRect: DOMRect;
  t: ThemeTokens;
  minWidth: number;
  onActivate: (item: MenuItem) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) {
  const [pos, setPos] = useState({ top: anchorRect.top - 5, left: anchorRect.right + 2 });

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 8;

    let left = anchorRect.right + 2;
    if (left + width > window.innerWidth - margin) {
      left = Math.max(margin, anchorRect.left - width - 2);
    }

    const maxTop = window.innerHeight - height - margin;
    const top = Math.max(margin, Math.min(anchorRect.top - 5, maxTop));

    setPos({ top, left });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorRect, items]);

  return (
    <div
      ref={panelRef}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position:     'fixed',
        top:          pos.top,
        left:         pos.left,
        zIndex:       2001,
        background:   t.bg,
        border:       t.border,
        borderRadius: 6,
        boxShadow:    t.shadow,
        minWidth,
        maxHeight:    'calc(100vh - 16px)',
        overflowY:    'auto',
        padding:      'var(--space2-4) 0',
        fontFamily:   'Inter, sans-serif',
      }}
    >
      {items.map((item, ii) => (
        <MenuItemRow key={item.id ?? ii} item={item} t={t} onActivate={onActivate} />
      ))}
    </div>
  );
}

// ── Menu ───────────────────────────────────────────────────────────────────

export function Menu({
  open, sections, onClose, position, anchorEl, theme = 'light', minWidth = 180, keepFocus = false,
}: MenuProps) {
  const t        = TOKENS[theme];
  const panelRef = useRef<HTMLDivElement>(null);

  // Derive the requested panel position from cursor or anchor.
  let top = 0, left = 0;
  if (position) {
    top  = position.y;
    left = position.x;
  } else if (anchorEl) {
    const r = anchorEl.getBoundingClientRect();
    top  = r.bottom + 4;
    left = r.left;
  }

  // Clamp the panel inside the viewport so it never overflows the webview.
  // Measured after layout (we need the panel's real size); flips/pulls back
  // from the right and bottom edges, keeping an 8px margin.
  const [pos, setPos] = useState({ top, left });
  useLayoutEffect(() => {
    if (!open) return;
    const el = panelRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 8;
    const maxLeft = window.innerWidth  - width  - margin;
    const maxTop  = window.innerHeight - height - margin;
    setPos({
      left: Math.max(margin, Math.min(left, maxLeft)),
      top:  Math.max(margin, Math.min(top,  maxTop)),
    });
  }, [open, top, left, sections]);

  // ── Submenu flyout state ────────────────────────────────────────────────
  // At most one submenu is open at a time; a short close delay lets the
  // cursor cross the gap between the trigger row and the flyout panel.
  const [submenu, setSubmenu] = useState<{ key: string; items: MenuItem[]; anchorRect: DOMRect } | null>(null);
  const submenuPanelRef       = useRef<HTMLDivElement>(null);
  const closeTimerRef         = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelSubmenuClose = () => {
    if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
  };
  const scheduleSubmenuClose = () => {
    cancelSubmenuClose();
    closeTimerRef.current = setTimeout(() => setSubmenu(null), 200);
  };

  useEffect(() => () => cancelSubmenuClose(), []);
  useEffect(() => { if (!open) setSubmenu(null); }, [open]);

  // Close on outside mousedown (ignore clicks on the anchor, panel, or open submenu)
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (submenuPanelRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, onClose, anchorEl]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const activate = (item: MenuItem) => {
    if (item.disabled || (item.submenu && item.submenu.length > 0)) return;
    item.onClick?.();
    onClose();
  };

  // When items carry descriptions, cap the panel width so the description text
  // wraps instead of forcing a very wide menu.
  const hasDescription = sections.some(s => s.items.some(i => i.description));
  const maxWidth = hasDescription ? Math.max(minWidth, 300) : undefined;

  return createPortal(
    <>
      <div
        ref={panelRef}
        onMouseDown={keepFocus ? (e => e.preventDefault()) : undefined}
        style={{
          position:     'fixed',
          top:          pos.top,
          left:         pos.left,
          zIndex:       2000,
          background:   t.bg,
          border:       t.border,
          borderRadius: 6,
          boxShadow:    t.shadow,
          minWidth,
          maxWidth,
          maxHeight:    'calc(100vh - 16px)',
          overflowY:    'auto',
          padding:      'var(--space2-4) 0',
          fontFamily:   'Inter, sans-serif',
        }}
      >
        {sections.map((section, si) => (
          <div key={si}>
            {/* Section header */}
            {section.header && (
              <div style={{
                padding:       '6px 12px var(--space2-4)',
                fontSize:      10,
                fontWeight:    600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase' as const,
                color:         t.headerColor,
                userSelect:    'none' as const,
              }}>
                {section.header}
              </div>
            )}

            {/* Menu items */}
            {section.items.map((item, ii) => {
              const key = `${si}-${ii}`;
              const hasSubmenu = !!item.submenu && item.submenu.length > 0;
              return (
                <MenuItemRow
                  key={item.id ?? ii}
                  item={item}
                  t={t}
                  onActivate={activate}
                  submenuOpen={submenu?.key === key}
                  onSubmenuEnter={hasSubmenu ? (el) => {
                    cancelSubmenuClose();
                    setSubmenu({ key, items: item.submenu!, anchorRect: el.getBoundingClientRect() });
                  } : undefined}
                  onSubmenuLeave={hasSubmenu ? scheduleSubmenuClose : undefined}
                />
              );
            })}

            {/* Divider between sections */}
            {si < sections.length - 1 && (
              <div style={{ height: 1, background: t.divider, margin: 'var(--space2-4) 0' }} />
            )}
          </div>
        ))}
      </div>

      {submenu && (
        <SubmenuPanel
          panelRef={submenuPanelRef}
          items={submenu.items}
          anchorRect={submenu.anchorRect}
          t={t}
          minWidth={minWidth}
          onActivate={activate}
          onMouseEnter={cancelSubmenuClose}
          onMouseLeave={scheduleSubmenuClose}
        />
      )}
    </>,
    document.body,
  );
}
