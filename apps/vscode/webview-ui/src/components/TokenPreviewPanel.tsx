import { ChevronRight, ChevronLeft, X, ExternalLink, Trash2, Unlink } from 'lucide-react';
import { IconButton } from './IconButton';
import { setMemberCopy } from '../utils/setMemberCopy';
import './TokenPreviewPanel.css';
import type { TokenNodeData } from './VarCanvasNode';
import { EditableField } from './VarCanvasNode';
import type { CollectionNodeData } from './CollectionNode';
import type { TokenEntry } from '../types';
import { CHECKER } from '../utils/color';
import { LiveSample, detectKind, pickRoles } from './LiveSample';
import { linkChainCopy, referenceLink } from '../utils/referenceCopy';
import { LinkChain } from './LinkChain';

interface Props {
  token?: TokenNodeData;
  collection?: CollectionNodeData;
  allTokens: TokenNodeData[];
  collapsed: boolean;
  expandedWidth?: number;
  onToggleCollapse: () => void;
  onClose: () => void;
  /** Open the token's source file in the editor, optionally at a 1-based line. */
  onFileOpen?: (file: string, line?: number) => void;
  /** Pan the canvas to a referenced token. The reference pills are plain labels without it. */
  onFocusToken?: (name: string) => void;
  /** Delete one member of the selected set. Without it the member rows have no delete button. */
  onDeleteMember?: (tokenName: string, collectionId: string) => void;
  /** Take one member out of the selected set. Without it the member rows have no unlink button. */
  onUnlinkMember?: (tokenName: string, collectionId: string) => void;
  /** The File section, where the token is declared. Left out where there are no files (the Figma plugin). */
  showSource?: boolean;
  /**
   * The whole link chain (where the value comes from, link by link, and what takes it) in place of the
   * References and Referenced by pills. The Figma plugin's: a variable is a value or a link, so the chain is its story.
   */
  linkChain?: boolean;
}

/** The panel's width while open: what the grip beside it may drag it to. */
export const PREVIEW_PANEL_WIDTH = { min: 160, max: 480, initial: 240 } as const;
/** The width after the grip on its left edge moved by `delta` (right is positive, so the panel narrows). */
export const previewWidthAfter = (width: number, delta: number) =>
  Math.max(PREVIEW_PANEL_WIDTH.min, Math.min(PREVIEW_PANEL_WIDTH.max, width - delta));

const LEVEL_LABEL: Record<number, string> = {
  0: 'Primitive',
  1: 'Semantic',
  2: 'Component',
};

const LEVEL_COLOR: Record<number, string> = {
  0: 'var(--text-secondary)',
  1: 'var(--seed-primary)',
  2: '#7c3aed',
};

/** Sanitise arbitrary strings (token names) into DOM-id-safe slugs. */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

function Pill({ id, label, color, onClick, title }: {
  id?: string; label: string; color?: string; onClick?: () => void; title?: string;
}) {
  const style: React.CSSProperties = {
    display:      'inline-block',
    padding:      'var(--spacing-2) 7px',
    borderRadius: 99,
    fontSize:     10,
    fontFamily:   "'JetBrains Mono', monospace",
    fontWeight:   500,
    background:   color ? `${color}18` : 'var(--surface-row-header)',
    color:        color ?? 'var(--text-secondary)',
    border:       `1px solid ${color ? `${color}44` : 'var(--outline-default)'}`,
    whiteSpace:   'nowrap',
  };
  const text = label.replace(/^--/, '');
  // A reference that can be followed is a button, so it takes focus and the keyboard.
  if (onClick) {
    return (
      <button id={id} type="button" title={title} onClick={onClick}
        style={{ ...style, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}>
        {text}
      </button>
    );
  }
  return <span id={id} style={style}>{text}</span>;
}

function Section({ id, label, children }: { id?: string; label: string; children: React.ReactNode }) {
  return (
    <div id={id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{
        fontSize:      9,
        fontWeight:    700,
        color:         'var(--text-label)',
        textTransform: 'uppercase',
        letterSpacing: '0.07em',
      }}>
        {label}
      </div>
      {children}
    </div>
  );
}

/** Source location: `file:line`, which opens the editor at that line. Plain text when there is no editor to open. */
function FileLink({ id, file, line, onOpen }: {
  id: string; file: string; line?: number; onOpen?: (file: string, line?: number) => void;
}) {
  const label = line !== undefined ? `${file}:${line}` : file;
  const textStyle: React.CSSProperties = {
    flex:       1,
    minWidth:   0,
    fontFamily: "'JetBrains Mono', monospace",
    fontSize:   10,
    color:      'var(--text-secondary)',
    wordBreak:  'break-all',
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space2-4)' }}>
      {onOpen ? (
        <button
          id={`${id}-path`}
          type="button"
          title={`Open ${label} in editor`}
          onClick={() => onOpen(file, line)}
          style={{
            ...textStyle, padding: 0, background: 'transparent', border: 'none',
            cursor: 'pointer', textAlign: 'left',
          }}
        >
          {label}
        </button>
      ) : (
        <div id={`${id}-path`} style={textStyle}>{label}</div>
      )}
      {onOpen && (
        <button
          id={`${id}-open`}
          title={`Open ${label} in editor`}
          onClick={() => onOpen(file, line)}
          style={{
            display:        'flex',
            alignItems:     'center',
            justifyContent: 'center',
            width:          18,
            height:         18,
            padding:        0,
            background:     'transparent',
            border:         'none',
            cursor:         'pointer',
            color:          'var(--seed-primary)',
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
}

function CollectionMemberRow({ token, resolvedColor, prefix, onFieldChange, onDelete, onUnlink }: {
  token: TokenEntry;
  resolvedColor: string | undefined;
  prefix: string;
  /** Same write-back contract as node rows: 'name' renames decl + every var() ref. */
  onFieldChange?: (tokenName: string, field: 'name' | 'value', newValue: string) => void;
  /** Shown under the pointer (or on keyboard focus) at the end of the row. */
  onDelete?: () => void;
  onUnlink?: () => void;
}) {
  const step = token.name.replace(prefix + '-', '');
  return (
    <div id={`ta-preview-member-${slug(token.name)}`} className="preview-member" style={{
      display:      'flex',
      alignItems:   'center',
      gap:          'var(--spacing-8)',
      padding:      'var(--spacing-5) var(--spacing-8)',
      background:   'var(--surface-workspace)',
      border:       '1px solid var(--outline-default)',
      borderRadius: 4,
      minWidth:     0,
      overflow:     'hidden',
    }}>
      <div style={{
        width:        14,
        height:       14,
        borderRadius: 3,
        flexShrink:   0,
        overflow:     'hidden',
        ...(resolvedColor ? CHECKER : {}),
        border:       resolvedColor
          ? '1px solid var(--outline-default)'
          : '1px dashed var(--outline-default)',
      }}>
        {resolvedColor && <div style={{ width: '100%', height: '100%', background: resolvedColor }} />}
      </div>

      {/* Step — editable; renaming rewrites the decl + every var() reference */}
      <div style={{ minWidth: 28, flexShrink: 0 }}>
        {onFieldChange ? (
          <EditableField
            value={step}
            fontSize={10}
            fontWeight={600}
            color="var(--text-primary)"
            onCommit={v => {
              const clean = v.trim().replace(/^--/, '').replace(new RegExp(`^${prefix.replace(/^--/, '')}-`), '');
              if (clean && clean !== step) { onFieldChange(token.name, 'name', `${prefix}-${clean}`); }
            }}
          />
        ) : (
          <span style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize:   10,
            fontWeight: 600,
            color:      'var(--text-primary)',
          }}>
            {step}
          </span>
        )}
      </div>

      {/* Raw value — editable; same pipeline as single-token edits */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {onFieldChange ? (
          <EditableField
            value={token.rawValue}
            fontSize={10}
            fontWeight={400}
            color="var(--text-secondary)"
            onCommit={v => {
              const clean = v.trim();
              if (clean && clean !== token.rawValue) { onFieldChange(token.name, 'value', clean); }
            }}
          />
        ) : (
          <span style={{
            fontFamily:   "'JetBrains Mono', monospace",
            fontSize:     10,
            color:        'var(--text-secondary)',
            display:      'block',
            whiteSpace:   'nowrap',
            overflow:     'hidden',
            textOverflow: 'ellipsis',
          }}>
            {resolvedColor ?? token.rawValue}
          </span>
        )}
      </div>

      {token.refs[0] && (
        <Pill label={token.refs[0]} color="var(--seed-primary)" />
      )}

      {(onUnlink || onDelete) && (
        <div className="preview-member__actions">
          {onUnlink && (
            <IconButton
              id={`ta-preview-member-unlink-${slug(token.name)}`}
              className="preview-member__btn"
              ariaLabel={setMemberCopy.unlink(token.name)}
              title={setMemberCopy.unlinkHint(token.name)}
              onClick={onUnlink}
              icon={<Unlink className="preview-member__icon" strokeWidth={1.75} />}
            />
          )}
          {onDelete && (
            <IconButton
              id={`ta-preview-member-delete-${slug(token.name)}`}
              className="preview-member__btn preview-member__btn--delete"
              ariaLabel={setMemberCopy.delete(token.name)}
              title={setMemberCopy.deleteHint(token.name)}
              onClick={onDelete}
              icon={<Trash2 className="preview-member__icon" strokeWidth={1.75} />}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function TokenPreviewPanel({
  token, collection, allTokens, collapsed, expandedWidth = PREVIEW_PANEL_WIDTH.initial, onToggleCollapse, onClose, onFileOpen, onFocusToken,
  onDeleteMember, onUnlinkMember, showSource = true, linkChain = false,
}: Props) {
  const referencedBy = token ? allTokens.filter(t => t.refs.includes(token.name)) : [];
  const levelColor   = LEVEL_COLOR[(token ?? collection)?.level ?? 0];
  const w = collapsed ? 36 : expandedWidth;

  return (
    <div id="ta-preview-panel" style={{
      width:         w,
      minWidth:      w,
      display:       'flex',
      flexDirection: 'column',
      background:    'var(--sidebar-bg)',
      overflow:      'hidden',
      transition:    'width 0.2s ease, min-width 0.2s ease',
      flexShrink:    0,
    }}>

      {/* ── Top controls ───────────────────────────────────────────────────── */}
      <div id="ta-preview-controls" style={{
        display:        'flex',
        alignItems:     'center',
        justifyContent: collapsed ? 'center' : 'space-between',
        padding:        collapsed ? 'var(--spacing-8) 0' : 'var(--spacing-8) 10px',
        borderBottom:   '1px solid var(--outline-default)',
        flexShrink:     0,
      }}>
        <button
          id="ta-preview-collapse-btn"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand panel' : 'Collapse panel'}
          style={{
            background: 'none',
            border:     'none',
            cursor:     'pointer',
            color:      'var(--text-secondary)',
            padding:    0,
            display:    'flex',
            alignItems: 'center',
          }}
        >
          {collapsed ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
        </button>

        {!collapsed && (
          <button
            id="ta-preview-close-btn"
            onClick={onClose}
            title="Close panel"
            style={{
              background: 'none',
              border:     'none',
              cursor:     'pointer',
              color:      'var(--text-secondary)',
              padding:    0,
              display:    'flex',
              alignItems: 'center',
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* ── Collection view ────────────────────────────────────────────────── */}
      {!collapsed && collection && (
        <div id="ta-preview-collection-view" style={{
          flex:           1,
          overflowY:      'auto',
          padding:        '12px 12px 20px',
          display:        'flex',
          flexDirection:  'column',
          gap:            'var(--spacing-16)',
        }}>

          {/* ── Collection header ─────────────────────────────────────────── */}
          <div id="ta-preview-collection-header" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)' }}>
            <div id="ta-preview-collection-level" style={{
              fontSize:      11,
              fontWeight:    600,
              color:         levelColor,
              letterSpacing: '0.02em',
            }}>
              {LEVEL_LABEL[collection.level] ?? `Level ${collection.level}`}
            </div>
            {/* Editable array name — commits a whole-array rename (every
                member decl + var() ref), same as double-clicking the node. */}
            {collection.onRename ? (
              <div id="ta-preview-collection-name">
              <EditableField
                value={collection.label}
                fontSize={12}
                fontWeight={500}
                color="var(--text-primary)"
                wrap
                onCommit={newVal => {
                  const clean = newVal.trim().replace(/^--/, '');
                  if (clean && clean !== collection.label && /^[\w-]+$/.test(clean)) {
                    collection.onRename?.(collection.id, clean);
                  }
                }}
              />
              </div>
            ) : (
              <div id="ta-preview-collection-name" style={{
                fontSize:   12,
                fontWeight: 500,
                color:      'var(--text-primary)',
                fontFamily: "'JetBrains Mono', monospace",
              }}>
                {collection.displayLabel ?? collection.label}
              </div>
            )}
            <div id="ta-preview-collection-count" style={{
              fontSize:   11,
              color:      'var(--text-secondary)',
              fontFamily: 'Inter, sans-serif',
            }}>
              {collection.tokens.length} tokens
            </div>
          </div>

          {/* ── Live sample — scans the collection's own members for bg/fg/
              border roles (it has real siblings to pick from, unlike a
              single token), rendered when the collection's name suggests a
              component kind. No render for the 'swatch' fallback — the
              member list below already shows every resolved colour. */}
          {collection.type === 'color' && detectKind(collection.label) !== 'swatch' && (() => {
            const roles = pickRoles(collection.tokens.map((t, i) => ({ name: t.name, color: collection.resolvedColors[i] })));
            return (
              <Section id="ta-preview-collection-live-sample" label="Live sample">
                <LiveSample kind={detectKind(collection.label)} {...roles} />
              </Section>
            );
          })()}

          {/* ── Member rows ───────────────────────────────────────────────── */}
          <Section id="ta-preview-members" label="Members">
            <div id="ta-preview-members-list" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {collection.tokens.map((t, i) => (
                <CollectionMemberRow
                  key={t.name}
                  token={t}
                  resolvedColor={collection.resolvedColors[i]}
                  prefix={collection.prefix}
                  onFieldChange={collection.onFieldChange}
                  {...(onDeleteMember ? { onDelete: () => onDeleteMember(t.name, collection.id) } : {})}
                  {...(onUnlinkMember ? { onUnlink: () => onUnlinkMember(t.name, collection.id) } : {})}
                />
              ))}
            </div>
          </Section>

          {/* ── File ──────────────────────────────────────────────────────── */}
          {showSource && (
            <Section id="ta-preview-collection-file" label="File">
              <FileLink id="ta-preview-collection-file" file={collection.file} line={collection.tokens.find(t => t.file === collection.file)?.line} onOpen={onFileOpen} />
            </Section>
          )}

        </div>
      )}

      {/* ── Single-token view (hidden when collapsed) ─────────────────────── */}
      {!collapsed && token && (
        <div id="ta-preview-token-view" style={{
          flex:           1,
          overflowY:      'auto',
          padding:        '12px 12px 20px',
          display:        'flex',
          flexDirection:  'column',
          gap:            'var(--spacing-16)',
        }}>

          {/* ── Token name + level badge ──────────────────────────────────── */}
          <div id="ta-preview-token-header" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space2-4)' }}>
            <div id="ta-preview-token-level" style={{
              fontSize:      11,
              fontWeight:    600,
              color:         levelColor,
              letterSpacing: '0.02em',
            }}>
              {LEVEL_LABEL[token.level]}
            </div>
            {/* Editable name — strips '--' for display, re-adds on commit (mirrors node behaviour) */}
            <div id="ta-preview-token-name">
            <EditableField
              value={token.displayName ?? token.name.replace(/^--/, '')}
              fontSize={12}
              fontWeight={500}
              color="var(--text-primary)"
              wrap
              onCommit={newVal => token.onFieldChange?.('name', `--${newVal}`)}
            />
            </div>
          </div>

          {/* ── Color swatch ──────────────────────────────────────────────── */}
          {token.sampleColor && (
            <Section id="ta-preview-resolved-color" label="Resolved color">
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-8)' }}>
                <div id="ta-preview-swatch" style={{
                  width:        32,
                  height:       32,
                  borderRadius: 6,
                  border:       '1px solid var(--outline-default)',
                  flexShrink:   0,
                  overflow:     'hidden',
                  ...CHECKER,
                }}>
                  <div style={{ width: '100%', height: '100%', background: token.sampleColor }} />
                </div>
                <span id="ta-preview-swatch-value" style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize:   11,
                  color:      'var(--text-secondary)',
                }}>
                  {token.sampleColor}
                </span>
              </div>
            </Section>
          )}

          {/* ── Live sample — a real UI element rendered with this token's
              resolved colour, when its name suggests what kind of component
              it belongs to (button/card/input/badge). No render for the
              'swatch' fallback — that would just repeat the swatch above. */}
          {token.type === 'color' && token.sampleColor && detectKind(token.name) !== 'swatch' && (
            <Section id="ta-preview-live-sample" label="Live sample">
              <LiveSample kind={detectKind(token.name)} bg={token.sampleColor} />
            </Section>
          )}

          {/* ── Raw value — editable, writes back to the CSS file ─────────── */}
          <Section id="ta-preview-raw-value" label="Raw value">
            <div id="ta-preview-raw-value-field" style={{
              background:   'var(--surface-workspace)',
              border:       '1px solid var(--outline-default)',
              borderRadius: 4,
              padding:      'var(--spacing-5) var(--spacing-8)',
            }}>
              <EditableField
                value={token.rawValue}
                fontSize={11}
                fontWeight={400}
                color="var(--text-secondary)"
                showDirtyBadge={token.isDirty}
                wrap
                onCommit={newVal => token.onFieldChange?.('value', newVal)}
              />
            </div>
          </Section>

          {/* ── File ──────────────────────────────────────────────────────── */}
          {showSource && (
            <Section id="ta-preview-token-file" label="File">
              <FileLink id="ta-preview-token-file" file={token.file} line={token.line} onOpen={onFileOpen} />
            </Section>
          )}

          {/* ── Link chain, in place of the pills below (the Figma plugin) ── */}
          {linkChain && (
            <Section id="ta-preview-link-chain" label={linkChainCopy.label}>
              <LinkChain token={token} tokens={allTokens} {...(onFocusToken ? { onFocus: onFocusToken } : {})} />
            </Section>
          )}

          {/* ── References (upstream) ─────────────────────────────────────── */}
          {!linkChain && token.refs.length > 0 && (
            <Section id="ta-preview-references" label="References">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space2-4)' }}>
                {token.refs.map(ref => (
                  <Pill
                    key={ref} id={`ta-preview-ref-${slug(ref)}`} label={ref} color="var(--seed-primary)"
                    title={onFocusToken ? referenceLink.title(ref) : undefined}
                    onClick={onFocusToken ? () => onFocusToken(ref) : undefined}
                  />
                ))}
              </div>
            </Section>
          )}

          {/* ── Referenced by (downstream) ────────────────────────────────── */}
          {!linkChain && referencedBy.length > 0 && (
            <Section id="ta-preview-referenced-by" label="Referenced by">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space2-4)' }}>
                {referencedBy.map(t => (
                  <Pill
                    key={t.name} id={`ta-preview-refby-${slug(t.name)}`} label={t.name} color={LEVEL_COLOR[t.level]}
                    title={onFocusToken ? referenceLink.title(t.name) : undefined}
                    onClick={onFocusToken ? () => onFocusToken(t.name) : undefined}
                  />
                ))}
              </div>
            </Section>
          )}

          {/* ── Empty state ───────────────────────────────────────────────── */}
          {!linkChain && token.refs.length === 0 && referencedBy.length === 0 && (
            <div id="ta-preview-no-connections" style={{
              fontSize:  11,
              color:     'var(--text-label)',
              textAlign: 'center',
              marginTop: 'var(--spacing-8)',
            }}>
              No connections
            </div>
          )}

        </div>
      )}
    </div>
  );
}
