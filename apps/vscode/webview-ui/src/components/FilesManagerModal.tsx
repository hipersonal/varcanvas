// ── FilesManagerModal — "File Management" (VAR-75) ──────────────────────────
//
// The expanded form of the sidebar's FILES list: every file in the parse set,
// with the tier its tokens sit in, and the controls to take files out of it
// ("−") or add files to it ("+", through VS Code's native picker).
//
// Edits are staged in a local draft and only committed on Submit, so Cancel is
// free. The draft model lives in utils/fileScope.ts; this component is
// presentation and interaction only.
//
// Figma: `Modal - file-manager` / `files-list` (Comps page).

import { useEffect, useMemo, useState } from 'react';
import {
  Globe, Tag, Puzzle, Shapes, Minus, Plus, RotateCcw, ExternalLink,
  FunnelX, FolderTree, TriangleAlert,
} from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { IconButton } from './IconButton';
import {
  addToParseSet, removeFromParseSet, fileTier, sameScope, sortByFolderThenName,
  type FileDraft, type FileScope, type FileTier,
} from '../utils/fileScope';
import { displayPath, PATH_DISPLAY_CYCLE, PATH_DISPLAY_LABEL, type PathDisplay } from '../utils/filePath';
import type { TokenEntry } from '../types';

const SANS = 'Inter, sans-serif';
const MONO = "'JetBrains Mono', monospace";

const TIER_COLUMN_WIDTH = 148;

interface TierMeta { label: string; icon: React.ReactNode }

const TIER_META: Record<FileTier, TierMeta> = {
  primitives: { label: 'Primitives', icon: <Globe  size={14} strokeWidth={1.5} /> },
  semantics:  { label: 'Semantics',  icon: <Tag    size={14} strokeWidth={1.5} /> },
  components: { label: 'Components', icon: <Puzzle size={14} strokeWidth={1.5} /> },
  mixed:      { label: 'Mixed',      icon: <Shapes size={14} strokeWidth={1.5} /> },
  empty:      { label: 'No tokens',  icon: <Minus  size={14} strokeWidth={1.5} /> },
};

/** Rows for files the graph cannot describe yet, or no longer can. */
const PENDING_META: TierMeta = { label: 'Not parsed yet', icon: <Plus size={14} strokeWidth={1.5} /> };
const MISSING_META: TierMeta = { label: 'Missing on disk', icon: <TriangleAlert size={14} strokeWidth={1.5} /> };

interface Props {
  open:    boolean;
  onClose: () => void;
  theme?:  'light' | 'dark';
  /** Files in the parse set right now (the graph's own list). */
  files:   string[];
  /** Every token, for the tier column. */
  tokens:  TokenEntry[];
  /** The scope currently in force. */
  scope:   FileScope;
  /** Files the native picker returned; null until it does. Consumed once. */
  picked:  string[] | null;
  onPickConsumed: () => void;
  /** Ask the extension to open the native file/folder picker. */
  onPick:  () => void;
  onSubmit:   (scope: FileScope) => void;
  onFileOpen: (file: string) => void;
}

export function FilesManagerModal({
  open, onClose, theme = 'light', files, tokens, scope, picked, onPickConsumed, onPick, onSubmit, onFileOpen,
}: Props) {
  const [draft,       setDraft]       = useState<FileDraft>({ files: [], scope });
  const [selected,    setSelected]    = useState<Set<string>>(new Set());
  const [hovered,     setHovered]     = useState<string | null>(null);
  const [pathDisplay, setPathDisplay] = useState<PathDisplay>('short');
  const [hideEmpty,   setHideEmpty]   = useState(false);

  const live          = useMemo(() => new Set(files), [files]);
  const persistedExtra = useMemo(() => new Set(scope.extra), [scope.extra]);
  const filesWithTokens = useMemo(() => new Set(tokens.map(t => t.file)), [tokens]);

  // Start from the set as it stands each time the modal opens. A manually added
  // file that has since vanished from disk is not in the graph but must still be
  // listed — it is the user's to remove.
  useEffect(() => {
    if (!open) { return; }
    const missing = scope.extra.filter(f => !live.has(f));
    setDraft({ files: [...files, ...missing], scope });
    setSelected(new Set());
    // Only the moment of opening is the signal; edits made while open must not
    // be reset by the graph refreshing underneath.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Picker results arrive asynchronously, after the native dialog closes.
  useEffect(() => {
    if (!open || picked === null) { return; }
    setDraft(d => addToParseSet(d, picked));
    onPickConsumed();
  }, [open, picked, onPickConsumed]);

  const rows = useMemo(() => {
    const sorted = sortByFolderThenName(draft.files);
    // "Hide files with no tokens" only judges files the graph knows about;
    // anything just added has not been parsed and must stay visible.
    return hideEmpty
      ? sorted.filter(f => !live.has(f) || filesWithTokens.has(f))
      : sorted;
  }, [draft.files, hideEmpty, live, filesWithTokens]);

  const excludedRows = useMemo(() => sortByFolderThenName(draft.scope.excluded), [draft.scope.excluded]);

  const tierFor = (file: string): TierMeta => {
    if (live.has(file))            { return TIER_META[fileTier(file, tokens)]; }
    if (persistedExtra.has(file))  { return MISSING_META; }
    return PENDING_META;
  };

  const toggleSelected = (file: string, additive: boolean) => {
    setSelected(prev => {
      if (!additive) { return prev.size === 1 && prev.has(file) ? new Set() : new Set([file]); }
      const next = new Set(prev);
      if (next.has(file)) { next.delete(file); } else { next.add(file); }
      return next;
    });
  };

  const removeSelected = () => {
    setDraft(d => removeFromParseSet(d, [...selected]));
    setSelected(new Set());
  };

  const changed = !sameScope(draft.scope, scope);

  return (
    <Modal
      title="File Management"
      open={open}
      onClose={onClose}
      theme={theme}
      width={504}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} style={{ padding: '0 var(--spacing-16)' }}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!changed}
            onClick={() => { onSubmit(draft.scope); onClose(); }}
            style={{ padding: '0 var(--spacing-16)' }}
          >
            Submit
          </Button>
        </>
      }
    >
      <div id="ta-files-manager" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--modal-padding)' }}>
        {/* ── Toolbar ─────────────────────────────────────────── */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--modal-padding)' }}>
          <IconButton
            id="ta-files-manager-filter-empty"
            ariaLabel={hideEmpty ? 'Show all files' : 'Hide files that have no tokens'}
            active={hideEmpty}
            onClick={() => setHideEmpty(v => !v)}
            icon={<FunnelX size={14} strokeWidth={1.75} />}
          />
          <IconButton
            id="ta-files-manager-toggle-path"
            ariaLabel={PATH_DISPLAY_LABEL[pathDisplay]}
            active={pathDisplay !== 'none'}
            onClick={() => setPathDisplay(m => PATH_DISPLAY_CYCLE[m])}
            icon={<FolderTree size={14} strokeWidth={1.75} />}
          />
        </div>

        {/* ── List ────────────────────────────────────────────── */}
        <div style={{
          border: '1px solid var(--outline-default)', borderRadius: 4,
          display: 'flex', flexDirection: 'column', minHeight: 0,
        }}>
          <div
            id="ta-files-manager-list"
            role="listbox"
            aria-multiselectable="true"
            aria-label="Files in the parse set"
            style={{ height: 300, overflowY: 'auto', padding: 4, display: 'flex', flexDirection: 'column', gap: 1 }}
          >
            {rows.length === 0 && (
              <p style={{ margin: 'auto', fontFamily: SANS, fontSize: 12, color: 'var(--text-secondary)' }}>
                No files in the parse set. Use + to add some.
              </p>
            )}

            {rows.map(file => {
              const isSelected = selected.has(file);
              const isHovered  = hovered === file;
              const tier       = tierFor(file);
              const isMissing  = tier === MISSING_META;
              const highlighted = isSelected || isHovered;
              return (
                <div
                  key={file}
                  role="option"
                  aria-selected={isSelected}
                  id={`ta-files-manager-row-${file.replace(/[^a-z0-9]+/gi, '-')}`}
                  onMouseEnter={() => setHovered(file)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={e => toggleSelected(file, e.metaKey || e.ctrlKey)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 16, height: 25, flexShrink: 0,
                    cursor: 'pointer', borderRadius: 2,
                    background: highlighted ? 'var(--sidebar-active-bg)' : 'transparent',
                    borderLeft: isSelected ? '2px solid var(--sidebar-active-border)' : '2px solid transparent',
                  }}
                >
                  <FileTypeBadge file={file} />
                  <span
                    title={file}
                    style={{
                      flex: 1, minWidth: 0, fontFamily: SANS, fontSize: 13,
                      color: isMissing ? 'var(--seed-danger)' : 'var(--text-primary)',
                      fontStyle: isMissing ? 'italic' : 'normal',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}
                  >
                    {displayPath(file, pathDisplay)}
                  </span>
                  <span style={{
                    width: TIER_COLUMN_WIDTH, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8,
                    paddingLeft: 8, borderLeft: '1px solid var(--outline-default)', height: 16,
                    fontFamily: SANS, fontSize: 13, color: isMissing ? 'var(--seed-danger)' : 'var(--text-secondary)',
                  }}>
                    {tier.icon}
                    {tier.label}
                  </span>
                  <span style={{ width: 22, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
                    {highlighted && live.has(file) && (
                      <button
                        type="button"
                        aria-label={`Open ${file} in editor`}
                        title={`Open ${file} in editor`}
                        onClick={e => { e.stopPropagation(); onFileOpen(file); }}
                        style={{ display: 'flex', padding: 0, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--seed-primary)' }}
                      >
                        <ExternalLink size={13} strokeWidth={1.5} />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}

            {excludedRows.length > 0 && (
              <>
                <span style={{
                  margin: '12px 0 4px 8px', fontFamily: SANS, fontSize: 11, fontWeight: 700,
                  textTransform: 'uppercase', letterSpacing: '1.1px', color: 'var(--text-secondary)',
                }}>
                  Excluded ({excludedRows.length})
                </span>
                {excludedRows.map(file => (
                  <div
                    key={file}
                    id={`ta-files-manager-excluded-${file.replace(/[^a-z0-9]+/gi, '-')}`}
                    style={{ display: 'flex', alignItems: 'center', gap: 16, height: 25, flexShrink: 0, opacity: 0.6, borderLeft: '2px solid transparent' }}
                  >
                    <FileTypeBadge file={file} />
                    <span title={file} style={{
                      flex: 1, minWidth: 0, fontFamily: SANS, fontSize: 13, color: 'var(--text-primary)',
                      textDecoration: 'line-through', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {displayPath(file, pathDisplay)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Include ${file} again`}
                      title="Include again"
                      onClick={() => setDraft(d => addToParseSet(d, [file]))}
                      style={{ display: 'flex', padding: '0 6px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--seed-primary)' }}
                    >
                      <RotateCcw size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* ── List actions ──────────────────────────────────── */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', padding: 8,
            borderTop: '1px solid var(--outline-default)',
          }}>
            <SquareButton
              id="ta-files-manager-remove"
              ariaLabel={selected.size > 1 ? `Remove ${selected.size} files from the parse set` : 'Remove file from the parse set'}
              disabled={selected.size === 0}
              onClick={removeSelected}
              icon={<Minus size={14} strokeWidth={1.75} />}
            />
            <SquareButton
              id="ta-files-manager-add"
              ariaLabel="Add files or folders to the parse set"
              onClick={onPick}
              icon={<Plus size={14} strokeWidth={1.75} />}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ── Pieces ────────────────────────────────────────────────────────────────

/** The small monospace "css" / "json" tag standing in for a file-type icon. */
function FileTypeBadge({ file }: { file: string }) {
  const ext = file.split('.').pop()?.toLowerCase() ?? '';
  return (
    <span aria-hidden style={{
      width: 30, flexShrink: 0, paddingLeft: 8, boxSizing: 'content-box',
      fontFamily: MONO, fontSize: 9, fontWeight: 700, textTransform: 'lowercase', color: 'var(--seed-primary)',
    }}>
      {ext}
    </span>
  );
}

function SquareButton({ id, icon, ariaLabel, onClick, disabled = false }: {
  id?: string; icon: React.ReactNode; ariaLabel: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      aria-label={ariaLabel}
      title={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 32, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--surface-workspace)', border: '1px solid var(--outline-default)', borderRadius: 4,
        color: 'var(--text-primary)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1,
      }}
    >
      {icon}
    </button>
  );
}
