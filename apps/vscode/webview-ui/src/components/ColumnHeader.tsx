import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowRightToLine, Columns2, Ellipsis, FolderCode,
  FoldHorizontal, Globe, Pencil, Puzzle, Shapes, Tag, Trash2, UnfoldHorizontal,
} from 'lucide-react';
import { Button } from './Button';
import { DropdownInput } from './DropdownInput';
import { Menu, type MenuItem, type MenuSection } from './Menu';
import type { SortMode } from '../types';
import { nextSortMode } from '../types';
import type { ColumnAction } from '../utils/columnOps';
import { MOD_KEY } from '../utils/platform';
import type { ColumnRole } from '../../../src/lib/columns';
import { SORT_ICON } from './SortIcons';
import { columnMenu, SORT_HINT, SORT_LABEL as SORT_COPY, SORT_OPTIONS } from '../utils/columnCopy';

// ColumnHeader — Figma columnHeader (node 160:2082): folder icon, title over the
// target folder, then the Sort and More buttons (Button Type=Link, 24px square).
// 38px tall content box, no rule beneath it.

// ── Sort options ───────────────────────────────────────────────────────────

const SORT_GROUPS = [{ header: 'Sort by', options: SORT_OPTIONS.map(value => ({ value, label: SORT_COPY[value] })) }];

const SORT_LABEL = SORT_COPY;

/** Icon beside each "Map as…" role. */
const ROLE_ICON: Record<ColumnRole, React.ReactNode> = {
  primitive: <Globe size={14} strokeWidth={1.5} />,
  semantic:  <Tag size={14} strokeWidth={1.5} />,
  component: <Puzzle size={14} strokeWidth={1.5} />,
};

const TITLE_STYLE: React.CSSProperties = {
  fontFamily:   'var(--font-subtitle2-family)',
  fontSize:     'var(--font-subtitle2-size)',
  lineHeight:   'var(--font-subtitle2-line-height)',
  fontWeight:   'var(--font-body2-bold-weight)',
  color:        'var(--column-header-title)',
  whiteSpace:   'nowrap',
};

const BUTTON_STYLE: React.CSSProperties = {
  width:  'var(--column-header-button-size)',
  height: 'var(--column-header-button-size)',
};

// ── Props ──────────────────────────────────────────────────────────────────

interface Props {
  label:            string;
  sortMode:         SortMode;
  onSortModeChange: (mode: SortMode) => void;
  theme?:           'light' | 'dark';
  width?:           number;
  /**
   * VAR-81: the folder this column's tokens currently come from, e.g.
   * `/design-system/tokens/semantic`. Read by VAR-126 as where a new token
   * created in this column goes; moving an *existing* token here is still
   * VAR-74's job — picking an option here never touches one.
   */
  targetPath?:         string;
  /** Every folder in this column, offered as the dropdown's options. */
  targetPathOptions?:  string[];
  onTargetPathChange?: (path: string) => void;
  /**
   * Titles of the columns either side, when there are any. They decide which
   * of the More menu's move/merge actions are offered, and name the target.
   */
  neighbours?:     { left?: string; right?: string };
  /**
   * Titles of the tier columns either side, which are what "Merge" sends tokens
   * to. They differ from `neighbours` when the converter column sits between.
   */
  mergeNeighbours?: { left?: string; right?: string };
  onColumnAction?: (action: ColumnAction) => void;
  /** What the column is mapped as, for the "Map as…" check mark (VAR-167). */
  role?:           ColumnRole;
  onMapAs?:        (role: ColumnRole) => void;
  /** Called with the new title when the column is renamed (VAR-167). */
  onRename?:       (title: string) => void;
  /** Open the title for editing — a column that has just been created asks for its name. */
  autoRename?:     boolean;
  onRenameEnd?:    () => void;
  /** Nothing is drawn in this column, so it can simply be deleted. */
  isEmpty?:        boolean;
  /** Another tier column would remain, so this one may be deleted. */
  canDelete?:      boolean;
  /**
   * `converters` heads the column of converter nodes (VAR-166): a title and
   * nothing else. It is not a tier, so there is no folder to create tokens in,
   * nothing to sort, and nothing to move or merge.
   */
  variant?: 'tier' | 'converters';
  /**
   * Which line names the column. `title` (the default) is the heading. `target` names it
   * on the target line instead, as `/label` in code: where new tokens go. The Figma plugin
   * names a collection this way, since a collection is where its variables are made.
   */
  labelAs?: 'title' | 'target';
  /**
   * Folded to a strip (see `ColumnRecord.collapsed`): the actions and the icons stand in a
   * column, and the title lies on its side, reading downwards. Nothing is drawn under it.
   */
  collapsed?: boolean;
  /** Fold or unfold the column. Left out, the header has no such button (the converter column does not fold). */
  onToggleCollapse?: () => void;
}

/** The target line's look: the column's target, in code, in the accent colour. */
const TARGET_STYLE: React.CSSProperties = {
  fontFamily:   'var(--font-code-small-family)',
  fontSize:     'var(--font-code-small-size)',
  fontWeight:   'var(--font-caption-bold-weight)',
  lineHeight:   'var(--font-subtitle2-line-height)',
  color:        'var(--column-header-path)',
  whiteSpace:   'nowrap',
  overflow:     'hidden',
  textOverflow: 'ellipsis',
};

// ── ColumnHeader ───────────────────────────────────────────────────────────

export function ColumnHeader({
  label, sortMode, onSortModeChange, theme = 'light', width = 240,
  targetPath, targetPathOptions, onTargetPathChange,
  neighbours = {}, mergeNeighbours = neighbours, onColumnAction, variant = 'tier',
  role, onMapAs, onRename, autoRename = false, onRenameEnd, isEmpty = false, canDelete = true,
  labelAs = 'title', collapsed = false, onToggleCollapse,
}: Props) {
  const isTier = variant === 'tier';
  const [open, setOpen] = useState(false);
  const btnRef          = useRef<HTMLSpanElement>(null);

  const [pathOpen, setPathOpen] = useState(false);
  const pathBtnRef              = useRef<HTMLButtonElement>(null);
  const hasTargetPath           = !!targetPathOptions && targetPathOptions.length > 0;

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef                 = useRef<HTMLSpanElement>(null);

  // Renaming: the title becomes a field. Enter or leaving it keeps the new name;
  // Escape keeps the old one.
  const [renaming, setRenaming] = useState(autoRename);
  const [draft, setDraft]       = useState(label);
  const inputRef                = useRef<HTMLInputElement>(null);
  const startRename = () => { if (onRename) { setDraft(label); setRenaming(true); } };
  useEffect(() => { if (autoRename) { setDraft(label); setRenaming(true); } }, [autoRename]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (renaming) { inputRef.current?.focus(); inputRef.current?.select(); } }, [renaming]);
  const finishRename = (keep: boolean) => {
    setRenaming(false);
    const next = draft.trim();
    if (keep && next !== '' && next !== label) { onRename?.(next); }
    onRenameEnd?.();
  };

  // More menu: moves first, merges second; an action with no neighbour on
  // that side isn't offered at all.
  const act = (action: ColumnAction) => () => onColumnAction?.(action);
  const { left, right } = neighbours;
  const mergeTo = mergeNeighbours;
  const create: MenuItem[] = [
    { id: 'create-left',  label: columnMenu.createLeft,  icon: <Columns2 size={14} />, onClick: act('insertLeft') },
    { id: 'create-right', label: columnMenu.createRight, icon: <Columns2 size={14} />, onClick: act('insertRight') },
  ];
  const settings: MenuItem[] = [];
  if (isTier && onRename) {
    settings.push({ id: 'rename', label: columnMenu.rename, icon: <Pencil size={14} />, onClick: startRename });
  }
  if (isTier && onMapAs) {
    settings.push({
      id: 'map-as', label: columnMenu.mapAs,
      submenu: (['primitive', 'semantic', 'component'] as const).map(r => ({
        id: `map-${r}`, label: columnMenu.roles[r], icon: ROLE_ICON[r], selected: role === r, onClick: () => onMapAs(r),
      })),
    });
  }
  const moves: MenuItem[] = [];
  const removal: MenuItem[] = [];
  if (left !== undefined) {
    moves.push({ id: 'move-left', label: columnMenu.moveLeft, icon: <ArrowLeft size={14} />, onClick: act('moveLeft') });
  }
  if (right !== undefined) {
    moves.push({ id: 'move-right', label: columnMenu.moveRight, icon: <ArrowRight size={14} />, onClick: act('moveRight') });
  }
  if (isTier && isEmpty) {
    // Nothing to send anywhere: it just goes.
    if (canDelete) {
      removal.push({ id: 'delete', label: columnMenu.delete, icon: <Trash2 size={14} />, danger: true, onClick: act('delete') });
    }
  } else if (isTier) {
    // A column with tokens in it has to say where they go, so deleting it is merging it.
    if (mergeTo.left !== undefined) {
      removal.push({
        id: 'merge-left', label: columnMenu.mergeLeft, icon: <ArrowLeftToLine size={14} />, danger: true,
        description: columnMenu.mergeHint(mergeTo.left), onClick: act('mergeLeft'),
      });
    }
    if (mergeTo.right !== undefined) {
      removal.push({
        id: 'merge-right', label: columnMenu.mergeRight, icon: <ArrowRightToLine size={14} />, danger: true,
        description: columnMenu.mergeHint(mergeTo.right), onClick: act('mergeRight'),
      });
    }
  }
  const moreSections: MenuSection[] = [
    { header: columnMenu.createHeader, items: onColumnAction ? create : [] },
    { items: settings },
    { items: moves },
    { items: removal },
  ].filter(s => s.items.length > 0);

  const SortIcon = SORT_ICON[sortMode];

  const kindIcon = isTier
    ? <FolderCode size={16} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--btn-secondary-icon)', strokeWidth: 'var(--icon-thickness)' }} />
    : <Shapes size={16} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--btn-secondary-icon)', strokeWidth: 'var(--icon-thickness)' }} />;
  const roleBadge = isTier && role && (
    <span role="img" aria-label={columnMenu.roleBadge[role]} title={columnMenu.roleBadge[role]} data-role={role}
      style={{ display: 'flex', flexShrink: 0, color: 'var(--btn-secondary-icon)' }}>
      {ROLE_ICON[role]}
    </span>
  );
  const moreButton = (
    <span ref={moreRef} style={{ display: 'flex' }}>
      <Button
        variant="link" title="Column options" ariaLabel="Column options" leadingIcon={<Ellipsis />}
        style={BUTTON_STYLE} disabled={moreSections.length === 0} onClick={() => setMoreOpen(v => !v)}
      />
    </span>
  );

  return (
    <>
      {collapsed ? (
        // The strip: what a header is, stood on end. The icons keep their way up and stack; only the title turns.
        <div
          data-collapsed="true"
          onDoubleClick={onToggleCollapse}
          title={onToggleCollapse ? columnMenu.expandHint : undefined}
          style={{
            width, boxSizing: 'border-box',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space2-8)',
            padding: 'var(--space2-8) 0',
            background: 'var(--surface-col-header)',
            border: '1px solid var(--column-header-outline)', borderRadius: 'var(--roundness-default)',
            userSelect: 'none',
          }}
        >
          <div className="nopan nodrag" style={{ display: 'flex', flexDirection: 'column' }}>
            {onToggleCollapse && (
              <Button
                variant="link" title={columnMenu.expand} ariaLabel={columnMenu.expand}
                leadingIcon={<UnfoldHorizontal />} style={BUTTON_STYLE} onClick={onToggleCollapse}
              />
            )}
            {moreButton}
          </div>
          {kindIcon}
          {roleBadge}
          <span
            title={label}
            style={{
              ...(labelAs === 'target' ? TARGET_STYLE : TITLE_STYLE),
              writingMode: 'vertical-rl', maxHeight: 240, overflow: 'hidden', textOverflow: 'ellipsis',
            }}
          >
            {labelAs === 'target' ? `/${label}` : label}
          </span>
        </div>
      ) : (
      <div style={{
        width,
        height:         38,
        boxSizing:      'content-box',
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'space-between',
        padding:        'var(--space2-8) 0',
        userSelect:     'none',
      }}>
        {/* Folder icon + title over the target folder */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space2-8)', minWidth: 0, flex: 1 }}>
          {isTier ? (
            <FolderCode
              size={16}
              aria-hidden="true"
              style={{ flexShrink: 0, color: 'var(--btn-secondary-icon)', strokeWidth: 'var(--icon-thickness)' }}
            />
          ) : (
            <Shapes
              size={16}
              aria-hidden="true"
              style={{ flexShrink: 0, color: 'var(--btn-secondary-icon)', strokeWidth: 'var(--icon-thickness)' }}
            />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space2-4)', minWidth: 0 }}>
            {renaming ? (
              <input
                ref={inputRef}
                className="nopan nodrag"
                aria-label="Column title"
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onBlur={() => finishRename(true)}
                onKeyDown={e => {
                  if (e.key === 'Enter')  { e.preventDefault(); finishRename(true); }
                  if (e.key === 'Escape') { e.preventDefault(); finishRename(false); }
                }}
                style={{ ...TITLE_STYLE, width: '100%', padding: 0, margin: 0, background: 'transparent', border: 'none', outline: '1px solid var(--column-header-title)', borderRadius: 2 }}
              />
            ) : labelAs === 'target' ? (
              <span title={label} style={TARGET_STYLE}>{`/${label}`}</span>
            ) : (
              <span
                title={onRename ? columnMenu.renameHint : undefined}
                // Double-clicking the title renames; double-clicking anywhere else on the header still selects the column.
                onDoubleClick={onRename ? (e => { e.stopPropagation(); startRename(); }) : undefined}
                style={{ ...TITLE_STYLE, overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {label}
              </span>
            )}
            {/* What the column is mapped as: by "Map as…" or by its title (VAR-167) */}
            {isTier && role && (
              <span
                role="img"
                aria-label={columnMenu.roleBadge[role]}
                title={columnMenu.roleBadge[role]}
                data-role={role}
                style={{ display: 'flex', flexShrink: 0, color: 'var(--btn-secondary-icon)' }}
              >
                {ROLE_ICON[role]}
              </span>
            )}
            </div>

            {/* Hidden for now: the column's target folder under the title (VAR-81 / VAR-126).
                Commented out rather than deleted so it can come straight back; the state,
                refs and props it reads (pathOpen, pathBtnRef, hasTargetPath) are still here.
            {isTier && hasTargetPath && (
              <button
                ref={pathBtnRef}
                className="nopan nodrag"
                title="Column's target folder — new tokens for this column are created here (VAR-126)"
                onClick={() => setPathOpen(v => !v)}
                style={{
                  display:        'block',
                  padding:        0,
                  background:     'transparent',
                  border:         'none',
                  cursor:         'pointer',
                  textAlign:      'left',
                  fontFamily:     'var(--font-code-xsmall-family)',
                  fontSize:       'var(--font-code-xsmall-size)',
                  fontWeight:     'var(--font-code-xsmall-weight)',
                  lineHeight:     'var(--font-code-xsmall-line-height)',
                  color:          'var(--column-header-path)',
                  textDecoration: pathOpen ? 'underline' : 'none',
                  maxWidth:       '100%',
                  overflow:       'hidden',
                  whiteSpace:     'nowrap',
                  textOverflow:   'ellipsis',
                }}
                onMouseEnter={e => { e.currentTarget.style.textDecoration = 'underline'; }}
                onMouseLeave={e => { if (!pathOpen) e.currentTarget.style.textDecoration = 'none'; }}
              >
                {targetPath ?? targetPathOptions![0]}
              </button>
            )}
            */}
          </div>
        </div>

        {/* Sort + More */}
        <div className="nopan nodrag" style={{ display: 'flex', flexShrink: 0 }}>
          {isTier && <span ref={btnRef} style={{ display: 'flex' }}>
            <Button
              variant="link"
              title={`Sort by — ${SORT_LABEL[sortMode]}. ${SORT_HINT[sortMode]} ${MOD_KEY}-click to cycle criteria.`}
              ariaLabel={`Sort by: ${SORT_LABEL[sortMode]}`}
              leadingIcon={<SortIcon />}
              style={BUTTON_STYLE}
              // VAR-127: plain click opens the menu; Ctrl/Cmd-click cycles the
              // criteria in place, so switching a column is one keystroke-and-click
              // rather than two clicks through a menu.
              onClick={e => {
                if (e.metaKey || e.ctrlKey) { onSortModeChange(nextSortMode(sortMode)); return; }
                setOpen(v => !v);
              }}
            />
          </span>}
          {moreButton}
          {onToggleCollapse && (
            <Button
              variant="link" title={columnMenu.collapse} ariaLabel={columnMenu.collapse}
              leadingIcon={<FoldHorizontal />} style={BUTTON_STYLE} onClick={onToggleCollapse}
            />
          )}
        </div>
      </div>
      )}

      {/* Sort dropdown — portalled to body */}
      <DropdownInput
        open={open}
        anchorEl={btnRef.current}
        value={sortMode}
        groups={SORT_GROUPS}
        onSelect={v => onSortModeChange(v as SortMode)}
        onClose={() => setOpen(false)}
        theme={theme}
      />

      {/* Hidden for now with the target folder above: its dropdown, portalled to body (VAR-81).
      {hasTargetPath && (
        <DropdownInput
          open={pathOpen}
          anchorEl={pathBtnRef.current}
          value={targetPath ?? targetPathOptions![0]}
          groups={[{ header: 'Folder', options: targetPathOptions!.map(p => ({ value: p, label: p })) }]}
          onSelect={v => onTargetPathChange?.(v)}
          onClose={() => setPathOpen(false)}
          theme={theme}
        />
      )}
      */}

      {/* More menu — move / merge the column */}
      <Menu
        open={moreOpen}
        anchorEl={moreRef.current}
        sections={moreSections}
        onClose={() => setMoreOpen(false)}
        theme={theme}
        minWidth={200}
      />
    </>
  );
}
