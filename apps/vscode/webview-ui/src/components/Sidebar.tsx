import { useEffect, useRef, useState } from 'react';
import {
  ALargeSmall, Blend, Braces, ChevronDown, ChevronRight, Clapperboard, Contrast, ExternalLink, FileCode2, FunnelX, FolderTree,
  FileCheckCorner, Layers, Maximize2, Monitor, MonitorSmartphone, Moon, Palette, PanelRightClose, PanelRightOpen, Ruler, Sigma,
  Sun, SunMoon, SwatchBook, Tag, ToggleRight, Type,
} from 'lucide-react';
import { CategoryFilter } from './CategoryFilter';
import { Chip } from './Chip';
import { sidebarCopy } from '../utils/sidebarCopy';
import './Sidebar.css';
import { CATEGORIES, type CategoryId } from '../utils/categories';
import { GripHandle } from './GripHandle';
import { AXIS_ORDER, type Variant, type VariantAxis } from '../../../src/lib/variants';
import { IconButton } from './IconButton';
import { displayPath, PATH_DISPLAY_CYCLE, PATH_DISPLAY_LABEL, type PathDisplay } from '../utils/filePath';
import { MOD_KEY } from '../utils/platform';
import { variantAxisHint, variantAxisLabel } from '../utils/variantCopy';

export interface SidebarCategory {
  id:        CategoryId;
  label:     string;
  /** A child of another category: drawn indented, with an elbow. */
  parent?:   CategoryId;
  /** Listed, but nothing can be filtered on it yet. */
  disabled?: boolean;
  /** How many there are in it, shown as a badge. Left out, the row has none. */
  count?:    number;
}

interface Props {
  id?: string;
  width?: number;
  /**
   * The narrow strip: each row keeps its icon and count, and the files list is a count of
   * the files selected. `width` is the strip's width then; the parent decides both.
   */
  collapsed?: boolean;
  /** Adds the button at the top that collapses and expands the sidebar. Left out, there is none. */
  onToggleCollapsed?: () => void;
  categories?: SidebarCategory[];
  /** The categories being filtered on; any number of them. */
  activeCategories?: ReadonlySet<CategoryId>;
  /** A click filters on that category alone; with Cmd/Ctrl (`additive`) it toggles the category in or out of the filter. */
  onCategoryClick?: (id: CategoryId, additive: boolean) => void;
  /** VAR-202: the ways the tokens differ — schemes, brands, breakpoints. The section is left out when there are none. */
  variants?: Variant[];
  /** Ids of the variants being filtered on. */
  activeVariants?: ReadonlySet<string>;
  onVariantClick?: (id: string) => void;
  /** Clicking an axis's parent row lifts the filter on its variants. Without it the parent rows are disabled. */
  onVariantAxisClick?: (axis: VariantAxis) => void;
  /** The "All" row, which lifts every variant filter so light and dark show together. Left out without it (a JSON project shows one theme at a time). */
  onVariantAllClick?: () => void;
  files?: string[];
  /** Set of file paths that contain at least one token — used by the hide-empty-files filter. */
  filesWithTokens?: Set<string>;
  activeFiles?: Set<string>;
  /** VAR-78: `additive` is a Ctrl/Cmd-click, which adds or removes the file instead of selecting it alone. */
  onFileClick?: (file: string, additive: boolean) => void;
  onFileOpen?: (file: string) => void;
  /** Hide the tokens that are not declared in the selected files (VAR-131). */
  hideNonActiveFile?: boolean;
  onHideNonActiveFileChange?: (v: boolean) => void;
  /** VAR-75: opens the FilesManager modal. Adds the expand button to the FILES header. */
  onManageFiles?: () => void;
  /**
   * Keep the FILES section on screen even when no file is in the parse set — after
   * the user has excluded everything it is the only way back to the FilesManager.
   */
  keepFilesSection?: boolean;
  /**
   * Height of the FILES list (px), once the user has dragged the handle above
   * it. Undefined keeps the default (up to 40% of the sidebar).
   */
  filesHeight?: number;
  onFilesHeightChange?: (height: number) => void;
}

/** Smallest the FILES list can be dragged to (px) — mirrors the sidecar's own floor. */
const SIDEBAR_FILES_MIN = 40;

/** The Figma nav-filters tree (utils/categories.ts). */
/** Least height (px) the categories/variants area keeps when the files list is dragged taller. */
const SIDEBAR_SCROLL_MIN = 120;

const NO_CATEGORIES: ReadonlySet<CategoryId> = new Set();
const NO_VARIANTS: Variant[] = [];
const NO_IDS: ReadonlySet<string> = new Set();

const DEFAULT_CATEGORIES: SidebarCategory[] = CATEGORIES.map(c => ({
  id: c.id, label: c.label, parent: c.parent, disabled: !c.supported,
}));

/** Sanitise arbitrary strings (file names, labels) into DOM-id-safe slugs. */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

export function Sidebar({
  id,
  width = 122,
  collapsed = false,
  onToggleCollapsed,
  categories = DEFAULT_CATEGORIES,
  activeCategories = NO_CATEGORIES,
  onCategoryClick,
  variants = NO_VARIANTS,
  activeVariants = NO_IDS,
  onVariantClick,
  onVariantAxisClick,
  onVariantAllClick,
  files = [],
  filesWithTokens,
  activeFiles = new Set(),
  onFileClick,
  onFileOpen,
  hideNonActiveFile = false,
  onHideNonActiveFileChange,
  onManageFiles,
  keepFilesSection = false,
  filesHeight,
  onFilesHeightChange,
}: Props) {
  const [hoveredFile,    setHoveredFile]    = useState<string | null>(null);
  const [hideEmptyFiles, setHideEmptyFiles] = useState(false);
  const [pathDisplay,    setPathDisplay]    = useState<PathDisplay>('none');
  // The FILES list folded away, leaving the header and a count of the files selected.
  const [filesFolded,    setFilesFolded]    = useState(false);

  // The FILES list's height once dragged. Local so the handle follows the
  // pointer at once; the parent hears every change and decides when to persist.
  const [height, setHeightState] = useState<number | undefined>(filesHeight);
  // A ref as well: the handle keeps the callback from the render it was grabbed
  // in, so a drag must read the latest height from here, not from state.
  const heightRef = useRef<number | undefined>(filesHeight);
  const setHeight = (h: number | undefined) => { heightRef.current = h; setHeightState(h); };
  useEffect(() => { setHeight(filesHeight); }, [filesHeight]);
  const rootRef = useRef<HTMLDivElement>(null);

  /** The tallest the list can be before it squeezes the categories and variants away (unbounded where unmeasurable). */
  const maxFilesHeight = (): number => {
    const root   = rootRef.current;
    const scroll = root?.querySelector('#ta-sidebar-scroll') as HTMLElement | null;
    const header = root?.querySelector('#ta-sidebar-files-header') as HTMLElement | null;
    if (!root || !scroll || !header) { return Infinity; }
    // Keep a few rows of the scrolling area in view above the list.
    const room = root.clientHeight - (scroll.getBoundingClientRect().top - root.getBoundingClientRect().top)
      - SIDEBAR_SCROLL_MIN - header.offsetHeight - 24;
    return room > SIDEBAR_FILES_MIN ? room : Infinity;
  };

  const resizeFiles = (deltaY: number) => {
    const list = rootRef.current?.querySelector('#files-list') as HTMLElement | null;
    const base = heightRef.current ?? list?.offsetHeight ?? 0;
    // The ceiling never sits below where the list already is: on a cramped
    // sidebar the measured room can be smaller than the list's natural height,
    // and dragging up must not shrink it.
    const ceiling = Math.max(maxFilesHeight(), base);
    const next = Math.round(Math.min(ceiling, Math.max(SIDEBAR_FILES_MIN, base - deltaY)));
    if (next === heightRef.current) { return; }
    setHeight(next);
    onFilesHeightChange?.(next);
  };

  const visibleFiles = (hideEmptyFiles && filesWithTokens)
    ? files.filter(f => filesWithTokens.has(f))
    : files;

  const hasSchemes = variants.some(v => v.axis === 'scheme');
  const selectedFiles = files.filter(f => activeFiles.has(f)).length;
  const filesCount = `${selectedFiles}/${files.length}`;
  const filesCountTitle = sidebarCopy.filesSelected(selectedFiles, files.length);

  return (
    <div id={id} ref={rootRef} className="sidebar" data-collapsed={collapsed || undefined} style={{
      width,
      display:       'flex',
      flexDirection: 'column',
      background:    'var(--sidebar-bg)',
      flexShrink:    0,
      height:        '100%',
      overflow:      'hidden',
    }}>

      {/* Categories and variants scroll together when the window is short, so the
          files list below keeps its place. */}
      <div id="ta-sidebar-scroll" className="sidebar__scroll" style={{ flex: '0 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>

      {/* ── Categories ──────────────────────────────────────────── */}
      <SectionLabel
        id="ta-sidebar-categories-label"
        collapsed={collapsed}
        action={onToggleCollapsed && (
          <IconButton
            id="ta-sidebar-toggle"
            ariaLabel={collapsed ? sidebarCopy.expand : sidebarCopy.collapse}
            onClick={onToggleCollapsed}
            icon={collapsed ? <PanelRightOpen size={16} strokeWidth={1.5} /> : <PanelRightClose size={16} strokeWidth={1.5} />}
          />
        )}
      >Categories</SectionLabel>

      <div id="ta-sidebar-categories" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)', flexShrink: 0, padding: '0 var(--space2-4)' }}>
        {categories.map((cat) => (
          <CategoryFilter
            key={cat.id}
            id={`ta-sidebar-cat-${cat.id}`}
            label={cat.label}
            icon={CATEGORY_ICONS[cat.id]}
            child={cat.parent !== undefined}
            active={activeCategories.has(cat.id)}
            disabled={cat.disabled}
            count={cat.count}
            compact={collapsed}
            onClick={(additive) => onCategoryClick?.(cat.id, additive)}
          />
        ))}
      </div>

      {/* ── Variants (VAR-202) ──────────────────────────────────── */}
      {variants.length > 0 && (
        <div id="ta-sidebar-variants" style={{ flexShrink: 0 }}>
          <SectionLabel id="ta-sidebar-variants-label" collapsed={collapsed}>Variants</SectionLabel>
          {/* "All" has no row of its own where there are modes: the Mode row is
              it (below). A project with brands or breakpoints but no scheme still
              needs a way back to everything, so it keeps one. */}
          {onVariantAllClick && !hasSchemes && (
            <div style={{ padding: '0 var(--space2-4) var(--space2-4)' }}>
              <CategoryFilter
                id="ta-sidebar-variants-all"
                label="All"
                icon={<Layers {...ICON} />}
                compact={collapsed}
                active={activeVariants.size === 0}
                onClick={onVariantAllClick}
              />
            </div>
          )}
          {AXIS_ORDER.map(axis => {
            const rows = variants.filter(v => v.axis === axis);
            if (rows.length === 0) { return null; }
            return (
              <div key={axis} id={`ta-sidebar-variants-${axis}`} role="group" aria-label={AXIS_LABEL[axis]}
                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)', padding: '0 var(--space2-4)' }}>
                {/* The axis is the parent row, as in the category tree. Clicking it
                    lifts the filter on its variants; with no way to (a JSON project
                    always has one theme on) it is listed, disabled. Mode is also
                    "All": pressed while nothing is filtered, and it lifts every filter. */}
                <CategoryFilter
                  id={`ta-sidebar-variants-${axis}-all`}
                  label={AXIS_LABEL[axis]}
                  title={variantAxisHint[axis]}
                  icon={AXIS_ICON[axis]}
                  compact={collapsed}
                  {...(axis === 'scheme' && onVariantAllClick
                    ? { active: activeVariants.size === 0, onClick: onVariantAllClick }
                    : { disabled: !onVariantAxisClick, onClick: () => onVariantAxisClick?.(axis) })}
                />
                {rows.map(v => (
                  <CategoryFilter
                    key={v.id}
                    id={`ta-sidebar-variant-${slug(v.id)}`}
                    label={v.label}
                    icon={variantIcon(v)}
                    compact={collapsed}
                    child
                    active={activeVariants.has(v.id)}
                    onClick={() => onVariantClick?.(v.id)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}

      </div>

      {/* Spacer — pushes files section down */}
      <div id="ta-sidebar-spacer" style={{ flex: 1, minHeight: 'var(--spacing-16)' }} />

      {/* ── Files ───────────────────────────────────────────────── */}
      {(files.length > 0 || keepFilesSection) && collapsed && (
        // The strip has no room for a list: the files are a count of those selected.
        <div id="ta-sidebar-files-summary" className="sidebar__files-summary" title={filesCountTitle} aria-label={filesCountTitle}>
          <FileCode2 size={16} strokeWidth={1.5} aria-hidden="true" />
          <Chip label={filesCount} />
        </div>
      )}
      {(files.length > 0 || keepFilesSection) && !collapsed && (
        <>
          {/* Drag up for a taller FILES list, down for a shorter one. Nothing to drag while it is folded. */}
          {!filesFolded && <GripHandle axis="y" label="Resize files list" onResize={resizeFiles} />}

          <div id="ta-sidebar-files-header" style={{
            display:       'flex',
            flexDirection: 'column',
            alignContent:  'flex-start',
            alignItems:    'stretch',
            padding:       'var(--spacing-8) var(--spacing-8) var(--spacing-16)',
            flexShrink:    0,
          }}>
            <div className="sidebar__files-title">
              <IconButton
                id="ta-sidebar-fold-files"
                ariaLabel={filesFolded ? sidebarCopy.expandFiles : sidebarCopy.collapseFiles}
                onClick={() => setFilesFolded(v => !v)}
                icon={filesFolded ? <ChevronRight size={14} strokeWidth={1.75} /> : <ChevronDown size={14} strokeWidth={1.75} />}
              />
              <span id="ta-sidebar-files-label" style={{
                fontSize:      13,
                fontWeight:    500,
                fontFamily:    'Inter, sans-serif',
                color:         'var(--sidebar-section-label)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}>Files</span>
              {filesFolded && <Chip label={filesCount} title={filesCountTitle} className="sidebar__files-count" />}
            </div>
            {!filesFolded && (
            <div id="ta-sidebar-files-actions" style={{ display: 'flex', alignItems: 'center' }}>
              <IconButton
                id="ta-sidebar-filter-empty-files"
                ariaLabel={hideEmptyFiles ? "Show all files" : "Hide files that have no tokens"}
                active={hideEmptyFiles}
                onClick={() => setHideEmptyFiles(v => !v)}
                icon={<FunnelX size={14} strokeWidth={1.75} />}
              />
              <IconButton
                id="ta-sidebar-toggle-path"
                ariaLabel={PATH_DISPLAY_LABEL[pathDisplay]}
                active={pathDisplay !== 'none'}
                onClick={() => setPathDisplay(m => PATH_DISPLAY_CYCLE[m])}
                icon={<FolderTree size={14} strokeWidth={1.75} />}
              />
              {onHideNonActiveFileChange && (
                <IconButton
                  id="ta-sidebar-toggle-active-file"
                  ariaLabel="Hide tokens not selected on files"
                  active={hideNonActiveFile}
                  onClick={() => onHideNonActiveFileChange(!hideNonActiveFile)}
                  icon={<FileCheckCorner size={14} strokeWidth={1.75} />}
                />
              )}
              {onManageFiles && (
                <IconButton
                  id="ta-sidebar-manage-files"
                  ariaLabel="Manage files"
                  onClick={onManageFiles}
                  icon={<Maximize2 size={14} strokeWidth={1.75} />}
                />
              )}
            </div>
            )}
          </div>

          {!filesFolded && (
          <div id="files-list" style={{
            margin:        '0 var(--spacing-8) var(--spacing-8)',
            border:        '1px solid var(--outline-default)',
            borderRadius:  4,
            padding:       'var(--space2-4)',
            overflowY:     'auto',
            display:       'flex',
            flexDirection: 'column',
            gap:           1,
            // Dragged: the user's height, yielding on a short window. Otherwise up to 40%.
            ...(height !== undefined
              ? { height, minHeight: SIDEBAR_FILES_MIN, maxHeight: 'none', flexShrink: 1 }
              : { flexShrink: 0, maxHeight: '40%' }),
          }}>
            {visibleFiles.map((file) => {
              const isActive  = activeFiles.has(file);
              const isHovered = file === hoveredFile && !isActive;
              const shortName = file.split('/').pop() ?? file;
              const label     = displayPath(file, pathDisplay);
              const showOpen  = isActive || isHovered;
              return (
                <div
                  key={file}
                  id={`ta-file-${slug(shortName)}`}
                  onMouseEnter={() => setHoveredFile(file)}
                  onMouseLeave={() => setHoveredFile(null)}
                  style={{
                    display:      'flex',
                    alignItems:   'center',
                    height:       25,
                    background:   isActive || isHovered ? 'var(--sidebar-active-bg)' : 'transparent',
                    borderLeft:   isActive
                      ? '2px solid var(--sidebar-active-border)'
                      : '2px solid transparent',
                    borderRadius: 2,
                    flexShrink:   0,
                    transition:   'background 0.1s',
                  }}
                >
                  {/* Selection toggle — Ctrl/Cmd+click to add/remove, plain click to select only this file */}
                  <button
                    id={`ta-file-${slug(shortName)}-select`}
                    title={`${file}${isActive ? ' (selected)' : ''} — ${MOD_KEY}+click to multi-select`}
                    onClick={(e) => onFileClick?.(file, e.ctrlKey || e.metaKey)}
                    style={{
                      flex:        1,
                      display:     'flex',
                      alignItems:  'center',
                      gap:         'var(--spacing-5)',
                      height:      '100%',
                      padding:     '0 4px 0 var(--spacing-8)',
                      textAlign:   'left',
                      background:  'transparent',
                      border:      'none',
                      cursor:      'pointer',
                      color:       isActive ? 'var(--sidebar-active-color)' : 'var(--sidebar-inactive-color)',
                      transition:  'color 0.1s',
                      minWidth:    0,
                    }}
                  >
                    <FileCode2 size={12} strokeWidth={1.5} style={{ flexShrink: 0 }} />
                    <span style={{
                      flex:         1,
                      fontSize:     11,
                      fontFamily:   'Inter, sans-serif',
                      fontWeight:   isActive ? 500 : 400,
                      whiteSpace:   'nowrap',
                      overflow:     'hidden',
                      textOverflow: 'ellipsis',
                      minWidth:     0,
                    }}>
                      {label}
                    </span>
                  </button>

                  {/* Open in editor — visible on active row and on hover */}
                  {showOpen && (
                    <button
                      id={`ta-file-${slug(shortName)}-open`}
                      title={`Open ${shortName} in editor`}
                      onClick={() => onFileOpen?.(file)}
                      style={{
                        display:        'flex',
                        alignItems:     'center',
                        justifyContent: 'center',
                        width:          22,
                        height:         '100%',
                        padding:        0,
                        background:     'transparent',
                        border:         'none',
                        cursor:         'pointer',
                        color:          isActive
                          ? 'var(--sidebar-active-color)'
                          : 'var(--sidebar-inactive-color)',
                        flexShrink:     0,
                        opacity:        0.55,
                        transition:     'opacity 0.1s',
                      }}
                      onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                      onMouseLeave={e => (e.currentTarget.style.opacity = '0.55')}
                    >
                      <ExternalLink size={11} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Section label ─────────────────────────────────────────────────────────

interface SectionLabelProps {
  id?: string;
  children: React.ReactNode;
  /** In the strip the name does not fit: a hairline stands in for it, and the action, if any, is centred. */
  collapsed?: boolean;
  /** A control at the end of the label, such as the sidebar's collapse button. */
  action?: React.ReactNode;
}

function SectionLabel({ id, children, collapsed = false, action }: SectionLabelProps) {
  if (collapsed) {
    return <div id={id} className="sidebar__label sidebar__label--collapsed">{action}</div>;
  }
  return (
    <div id={id} className={action ? 'sidebar__label sidebar__label--action' : undefined} style={{
      padding:       'var(--spacing-8) var(--spacing-8) var(--spacing-16)',
      fontSize:      13,
      fontWeight:    500,
      fontFamily:    'Inter, sans-serif',
      color:         'var(--sidebar-section-label)',
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      flexShrink:    0,
    }}>
      {children}
      {action}
    </div>
  );
}

// ── Icon registry ─────────────────────────────────────────────────────────

const ICON = { size: 16, strokeWidth: 1.5 };

const AXIS_LABEL = variantAxisLabel;
const AXIS_ICON: Record<VariantAxis, React.ReactNode> = {
  scheme: <SunMoon {...ICON} />, brand: <Tag {...ICON} />, media: <MonitorSmartphone {...ICON} />,
};

/** A scheme reads as the sun or moon it is; anything else on that axis (high contrast) as a contrast dial. */
function variantIcon(v: Variant): React.ReactNode {
  if (v.axis === 'brand') { return <Tag {...ICON} />; }
  if (v.axis === 'media') { return <Monitor {...ICON} />; }
  const id = v.id.toLowerCase();
  if (/(^|[:\-_])(dark|night|midnight)([\-_]|$)/.test(id)) { return <Moon {...ICON} />; }
  if (/(^|[:\-_])(light|day|default)([\-_]|$)/.test(id)) { return <Sun {...ICON} />; }
  return <Contrast {...ICON} />;
}
const CATEGORY_ICONS: Record<CategoryId, React.ReactNode> = {
  color:        <SwatchBook {...ICON} />,
  'color-sets': <Palette {...ICON} />,
  numerical:    <Sigma {...ICON} />,
  spacing:      <Ruler {...ICON} />,
  timing:       <Clapperboard {...ICON} />,
  font:         <Type {...ICON} />,
  string:       <ALargeSmall {...ICON} />,
  composite:    <ALargeSmall {...ICON} />,
  effects:      <Blend {...ICON} />,
  selectors:    <Braces {...ICON} />,
  animation:    <Clapperboard {...ICON} />,
  boolean:      <ToggleRight {...ICON} />,
};
