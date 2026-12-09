import { useEffect, useRef, useState } from 'react';
import { Sparkles, SquareFunction, Type } from 'lucide-react';
import type { Node, NodeProps } from '@xyflow/react';
import { BaseNode } from './base-node';
import { Connector } from './Connector';
import { CardToggle } from './CardToggle';
import { CHECKER } from '../utils/color';
import { colorModifierCopy } from '../utils/colorModifierCopy';
import { AutocompleteInput } from './AutocompleteInput';
import type { Suggestion } from '../utils/valueSuggestions';
import { COMPOSITE_HEADER_MIN, COMPOSITE_ROW_H, compositeHeight } from '../utils/columnLayout';

// ── CompositeNode ──────────────────────────────────────────────────────────
//
// A token whose value is made of several parameters, each of which can be
// bound to a variable of its own — a box-shadow whose x, y, blur, spread and
// colour are five separate tokens (VAR-130).
//
// Built from `TokenFlowNode | card-shadow-fx` and `TokenFlowNode |
// composite-default` (Figma "Comps", component set 28:579, Token-Type=Effect).
//
// The connector layout is the point of the component: EVERY parameter row
// carries its own pair of handles, so an edge lands on `blur` rather than on
// the card, and the canvas can show which token feeds which parameter. The
// card keeps its own pair for the composite taken as one value.

/** One parameter of a composite value. */
export interface CompositePart {
  /** Stable id — the DTCG role (`offsetX`, `blur`, `color`…). Used as the handle id. */
  role:  string;
  /** Row label as shown, e.g. "blur-radius". */
  label: string;
  /** Literal value ("10px") — ignored when `ref` is set. */
  value?: string;
  /** Token this parameter is bound to, e.g. `--shadow-blur-md`. */
  ref?:  string;
  /** Typed, never bound: the row has no connectors (a calc() operator). */
  literal?: boolean;
}

export type CompositeNodeData = {
  name:      string;
  parts:     CompositePart[];
  /** What the token is: `shadow`, `border`, `typography`, or `cssFunction` (calc, min, max, clamp). */
  dtcgType?: string;
  /** Heading above the rows, e.g. the theme a set of values belongs to. */
  modeLabel?: string;
  /** Collapsed hides the rows and their handles; the card keeps its own. */
  expanded?: boolean;
  cardWidth?: number;
  isDirty?:  boolean;
  onToggleExpand?: () => void;
  /**
   * Commit a new value for one parameter, as CSS text: a literal (`12px`) or a
   * reference (`var(--shadow-color)`). Without it the rows are read-only.
   */
  onPartChange?: (role: string, value: string) => void;
  /** Modifier held or multi-selection: clicks select rather than edit (same flag as VarCanvasNode). */
  editingLocked?: boolean;
  /** What each parameter can complete to while typing, by part role (VAR-159). */
  partSuggestions?: Record<string, Suggestion[]>;
  /** A colour modifier's colours, resolved: the one it starts from and the one it gives. */
  modifierSwatch?: { before?: string; after?: string };
};

// Shared with the column layout, which reserves room for the card by the same numbers.
const ROW_HEIGHT  = COMPOSITE_ROW_H;
const HEADER_MIN  = COMPOSITE_HEADER_MIN;

/** Handle ids are part of the contract with the edge builder — keep them derivable. */
export const partTargetId = (role: string) => `part-${role}`;
export const partSourceId = (role: string) => `part-${role}-out`;

export function CompositeNode({ data, selected }: NodeProps<Node<CompositeNodeData>>) {
  const displayName = data.name.replace(/^--/, '');
  const expanded    = data.expanded ?? true;
  const width       = data.cardWidth ?? 240;

  return (
    <>
      {/* Card-level handles sit against the header, not the card's mid-height,
          so they stay put as rows are added or the card collapses. */}
      <Connector type="target" id="target" top={HEADER_MIN / 2 + 8} />

      <BaseNode style={{
        display:              'flex',
        flexDirection:        'column',
        width,
        padding:              'var(--space2-8) 0',
        gap:                  'var(--space2-8)',
        background:           selected ? 'var(--node-card-bg-selected)' : 'var(--node-card-bg)',
        backdropFilter:       'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        border:               selected ? '1px solid var(--node-card-border-selected)' : '1px solid var(--node-card-border)',
        borderRadius:         'var(--nodes-roundness)',
        boxSizing:            'border-box',
        boxShadow:            selected ? 'var(--node-card-shadow-selected)' : 'var(--node-card-shadow)',
        cursor:               'default',
        transition:           'background 0.15s, box-shadow 0.15s',
      }}>

        {/* ── Header ── */}
        <div style={{
          display:      'flex',
          alignItems:   'center',
          gap:          'var(--space2-8)',
          minHeight:    HEADER_MIN,
          padding:      '0 var(--space2-8)',
          boxSizing:    'border-box',
        }}>
          {/* `sample_shadow` in Figma: an effect glyph on a soft disc, standing
              in for the swatch an ordinary token shows. A colour modifier shows its
              colours instead: what it starts from and what it gives, split across the disc. */}
          {data.dtcgType === 'colorModifier' ? (
            <ModifierSwatch before={data.modifierSwatch?.before} after={data.modifierSwatch?.after} />
          ) : (
          <div style={{
            width: 24, height: 24, flexShrink: 0, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--sidebar-active-bg)',
            color: 'var(--icon-secondary)',
          }}>
            {data.dtcgType === 'typography'
              ? <Type size={14} strokeWidth={1.5} aria-label="Font" />
              : data.dtcgType === 'cssFunction'
                ? <SquareFunction size={14} strokeWidth={1.5} aria-label="CSS function" />
                : <Sparkles size={14} strokeWidth={1.5} aria-label="Shadow" />}
          </div>
          )}

          {/* Name only. A composite has no single value to show, and the Figma
              component leaves the second line out rather than printing a dash. */}
          <span style={{
            flex: 1, minWidth: 0,
            fontFamily:   "'JetBrains Mono', monospace",
            fontSize:     16,
            fontWeight:   700,
            lineHeight:   '18px',
            color:        selected ? 'var(--node-name-selected)' : 'var(--node-name-color)',
            overflow:     'hidden',
            textOverflow: 'ellipsis',
            whiteSpace:   'nowrap',
          }}>
            {displayName}
            {data.isDirty && (
              <span
                aria-label="unsaved"
                style={{
                  display: 'inline-block', width: 6, height: 6, marginLeft: 6,
                  borderRadius: '50%', background: 'var(--seed-primary)',
                  verticalAlign: 'middle',
                }}
              />
            )}
          </span>

          <CardToggle
            expandable={data.parts.length > 0}
            expanded={expanded}
            onToggle={() => data.onToggleExpand?.()}
            subject="parameters"
          />
        </div>

        {/* ── Parameter rows ── */}
        {expanded && data.parts.length > 0 && (
          <div style={{
            display: 'flex', flexDirection: 'column',
            borderTop: '1px solid var(--node-card-border)',
          }}>
            {data.modeLabel && (
              <span style={{
                fontFamily: 'Inter, sans-serif',
                fontSize:   12,
                fontWeight: 600,
                lineHeight: '22px',
                color:      'var(--text-secondary)',
                padding:    '0 var(--space2-8)',
              }}>
                {data.modeLabel}
              </span>
            )}

            {data.parts.map(part => (
              <div
                key={part.role}
                data-part-role={part.role}
                style={{
                  position:      'relative',
                  display:       'flex',
                  alignItems:    'center',
                  gap:           3,
                  height:        ROW_HEIGHT,
                  padding:       '5px var(--space2-8)',
                  boxSizing:     'border-box',
                  borderBottom:  '1px solid var(--node-card-border)',
                }}
              >
                <span style={{
                  flex: 1, minWidth: 0,
                  fontFamily:   'Inter, sans-serif',
                  fontSize:     14,
                  fontWeight:   500,
                  lineHeight:   '20px',
                  color:        'var(--text-secondary)',
                  overflow:     'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace:   'nowrap',
                }}>
                  {part.label}
                </span>

                <PartValue
                  part={part}
                  editable={!!data.onPartChange && !data.editingLocked}
                  suggestions={data.partSuggestions?.[part.role]}
                  onCommit={value => data.onPartChange?.(part.role, value)}
                />

                {!part.literal && <Connector type="target" id={partTargetId(part.role)} top="50%" />}
                {!part.literal && <Connector type="source" id={partSourceId(part.role)} top="50%" />}
              </div>
            ))}
          </div>
        )}
      </BaseNode>

      <Connector type="source" id="source" top={HEADER_MIN / 2 + 8} />
    </>
  );
}

/**
 * A colour modifier's swatch: the colour it starts from in the upper half, the colour it
 * gives in the lower, over the checkerboard so a change of opacity shows. Either may be
 * missing (a source that isn't a colour yet): that half shows the board.
 */
function ModifierSwatch({ before, after }: { before?: string; after?: string }) {
  const half = (c: string | undefined) => c ?? 'transparent';
  return (
    <div
      role="img"
      aria-label={colorModifierCopy.swatch(before ?? '—', after ?? '—')}
      title={colorModifierCopy.swatch(before ?? '—', after ?? '—')}
      style={{
        width: 24, height: 24, flexShrink: 0, borderRadius: '50%', overflow: 'hidden', boxSizing: 'border-box',
        ...CHECKER,
        border: before || after ? '2px solid var(--node-swatch-border)' : '1.5px solid var(--node-card-border)',
      }}
    >
      <div style={{ width: '100%', height: '100%', background: `linear-gradient(135deg, ${half(before)} 50%, ${half(after)} 50%)` }} />
    </div>
  );
}

/**
 * One parameter's value. A bound parameter reads as the token it points at
 * (`→ shadow-color`), matching how a referencing token renders on the ordinary
 * card; editing shows the CSS behind it (`var(--shadow-color)`), so typing a
 * literal detaches it and typing a var() binds it.
 */
function PartValue({ part, editable, suggestions, onCommit }: {
  part: CompositePart;
  editable: boolean;
  suggestions?: Suggestion[];
  onCommit: (value: string) => void;
}) {
  const raw = part.ref ? `var(${part.ref})` : part.value ?? '';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft]     = useState(raw);
  const inputRef              = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!editing) { setDraft(raw); } }, [raw, editing]);
  useEffect(() => { if (editing) { inputRef.current?.select(); } }, [editing]);

  const text: React.CSSProperties = {
    flex: 1, minWidth: 0,
    fontFamily:   "'JetBrains Mono', monospace",
    fontSize:     14,
    fontWeight:   500,
    lineHeight:   '18px',
    color:        part.ref ? 'var(--seed-primary)' : 'var(--text-code)',
    overflow:     'hidden',
    textOverflow: 'ellipsis',
    whiteSpace:   'nowrap',
  };

  if (editing && suggestions && suggestions.length > 0) {
    return (
      <AutocompleteInput
        className="nopan nodrag"
        ariaLabel={`${part.label} value`}
        value={draft}
        onChange={setDraft}
        suggestions={suggestions}
        autoFocus
        selectOnFocus
        onCommit={v => { setEditing(false); if (v.trim() !== raw) { onCommit(v.trim()); } }}
        onCancel={() => { setDraft(raw); setEditing(false); }}
        style={{
          ...text, color: 'var(--text-primary)',
          outline: '1px solid var(--outline-selected)', borderRadius: 2,
        }}
      />
    );
  }

  if (editing) {
    const commit = () => {
      setEditing(false);
      if (draft.trim() !== raw) { onCommit(draft.trim()); }
    };
    return (
      <input
        ref={inputRef}
        autoFocus
        className="nopan nodrag"
        aria-label={`${part.label} value`}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter')  { e.preventDefault(); commit(); }
          if (e.key === 'Escape') { setDraft(raw); setEditing(false); }
          e.stopPropagation();
        }}
        style={{
          ...text, color: 'var(--text-primary)',
          padding: 0, border: 'none', outline: '1px solid var(--outline-selected)',
          borderRadius: 2, background: 'transparent',
        }}
      />
    );
  }

  return (
    <span
      className={editable ? 'nopan nodrag' : undefined}
      role={editable ? 'button' : undefined}
      tabIndex={editable ? 0 : undefined}
      aria-label={editable ? `Edit ${part.label}` : undefined}
      title={editable ? 'Click to edit' : undefined}
      onClick={editable ? e => { e.stopPropagation(); setEditing(true); } : undefined}
      onKeyDown={editable ? e => { if (e.key === 'Enter') { setEditing(true); } } : undefined}
      style={{ ...text, cursor: editable ? 'text' : 'default' }}
    >
      {part.ref ? `→ ${part.ref.replace(/^--/, '')}` : part.value ?? ''}
    </span>
  );
}

/** Height a composite card occupies, for the column layout to place the next node. */
export { compositeHeight };
