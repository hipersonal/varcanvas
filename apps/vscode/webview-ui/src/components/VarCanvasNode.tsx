import { useState, useRef, useEffect, useMemo } from 'react';
import { FileText, MoveVertical, Pin, Quote, Sigma } from 'lucide-react';
import { TokenSampleText } from './TokenSampleText';
import type { Node, NodeProps } from '@xyflow/react';
import { CHECKER } from '../utils/color';
import { BaseNode } from './base-node';
import { Connector } from './Connector';
import { AutocompleteInput } from './AutocompleteInput';
import type { Suggestion } from '../utils/valueSuggestions';
import { newToken } from '../utils/newTokenCopy';
import { fileField as fileCopy } from '../utils/edgeCopy';
import { variantChip } from '../utils/variantCopy';
import { swatchCopy } from '../utils/cardCopy';
import { Chip } from './Chip';

export type TokenNodeData = {
  name: string;
  rawValue: string;
  refs: string[];
  file: string;
  /** 1-based line of the declaration in `file`. */
  line?: number;
  level: number;
  type?: 'color' | 'text' | 'spacing';
  /** DTCG `$type`; undefined when the value is untyped (VAR-174). */
  dtcgType?: string;
  sampleColor?: string;
  /** Keywords and tokens the value field can complete to (VAR-159). */
  valueSuggestions?: Suggestion[];
  isDirty?: boolean;
  /** Pinned to the canvas by hand: shown whatever the filters say. */
  isPinned?: boolean;
  /**
   * True when this node is part of a multi-selection (≥2 nodes selected).
   * When set, inline editing is blocked so bulk actions take precedence.
   */
  editingLocked?: boolean;
  /** Card width in canvas px — follows the column's drag-resized width. */
  cardWidth?: number;
  /** Just-created token: open the name field in edit mode as soon as it mounts/updates. */
  autoFocusName?: boolean;
  /** Open the value field in edit mode as soon as this becomes true (a draft moving on from its name). */
  autoFocusValue?: boolean;
  /**
   * A token being created, not yet in any file: its name and value are filled in
   * on the card, and nothing is written until both are entered. It has no
   * connectors, since there is nothing yet to connect to.
   */
  isDraft?: boolean;
  /** Abandon a draft: Escape, or leaving a field without entering anything. */
  onCancelDraft?: () => void;
  onFieldChange?: (field: 'name' | 'value', newValue: string) => void;
  /** Open the Edit Color modal: given only for a literal colour, and asked for by double-clicking the swatch. */
  onEditColour?: () => void;
  /**
   * The third field of a token being created: the file it is saved in, opened under the value once
   * name and value are in. It offers the files of the File Manager; Enter takes it, leaving it
   * (or Escape) abandons the draft.
   */
  fileField?: { value: string; files: string[]; onCommit: (file: string) => void };
  /**
   * What variant this card shows, as chips beside the name: its mode or theme, and any
   * breakpoint. Left out while the canvas is not showing variants.
   */
  variantChips?: string[];
  /**
   * What the card calls the variable, when that is not its CSS name less the dashes. The Figma plugin
   * gives the whole path, `collection/group/variable`. An edit of it still reports `--` and the new text.
   */
  displayName?: string;
  /** The same for the variable this one links to, in "→ name". */
  displayRef?: string;
  /** Kept under the filter for its base value (see projectTokens): the chip explains that instead. */
  inheritedIn?: boolean;
  /**
   * The glyph to draw in place of the one the CSS type gives. The Figma plugin sets
   * `number` for a Number variable, which is a number whatever its name says.
   */
  glyph?: 'number';
  /**
   * This card is one of a token's other variants, drawn under the token's own. It is
   * selected and edited like any card, but it is not dragged: a variant has no place in
   * the column's order.
   */
  isVariant?: boolean;
  /** On a variant card: the token whose card it sits under, and which row it is among that token's variants. */
  variantOf?: string;
  variantIndex?: number;
};

// Colour for value text by depth level; levels beyond 2 repeat the deepest colour.
export function refColor(level: number): string {
  if (level <= 0) return 'var(--node-value-color)';
  if (level === 1) return 'var(--seed-primary)';
  return '#7c3aed';
}

// ── Editable field ─────────────────────────────────────────────────────────

export interface EditableFieldProps {
  value: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  showDirtyBadge?: boolean;
  /** When true, text wraps instead of truncating — use this in wider contexts like the preview panel. */
  wrap?: boolean;
  /**
   * When true, clicking the field does NOT enter edit mode.
   * Used during multi-select to prevent accidental individual edits.
   */
  locked?: boolean;
  /** Open in edit mode as soon as this becomes true (e.g. a just-created token). */
  autoFocus?: boolean;
  /**
   * Part of a token being created. Empty is not an answer: Enter on an empty
   * field stays put, and leaving it, or leaving it unchanged, calls `onCancel`
   * instead of committing. Enter on a pre-filled value accepts it.
   */
  creating?: boolean;
  /** Escape, or (when `creating`) leaving the field without entering anything. */
  onCancel?: () => void;
  /** Shown while the field is empty and being edited. */
  placeholder?: string;
  /** Offer DevTools-style completion while typing (VAR-159). */
  suggestions?: Suggestion[];
  /** Full value on hover, for a field that truncates (a String's text). */
  title?: string;
  onCommit: (newValue: string) => void;
}

export function EditableField({ value, fontSize, fontWeight, color, showDirtyBadge, wrap, locked, autoFocus, creating, onCancel, placeholder, suggestions, title, onCommit }: EditableFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDraft(value); }, [value]);
  // Exit edit mode if the field becomes locked mid-edit (e.g. another node gets selected)
  useEffect(() => { if (locked && editing) { setDraft(value); setEditing(false); } }, [locked, editing, value]);
  // Take the focus once the field is up. A field opened from a click (a new token's
  // card appears under the menu item that was clicked) can lose it to that click
  // finishing, so it is claimed again a moment later if it did.
  useEffect(() => {
    if (!editing) { return; }
    const el = inputRef.current;
    el?.focus(); el?.select();
    const retry = setTimeout(() => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }, 50);
    return () => clearTimeout(retry);
  }, [editing]);
  // The node mounts before the extension's follow-up 'focusToken' message
  // sets this prop, so react to it turning true rather than only on mount.
  useEffect(() => { if (autoFocus) { setEditing(true); } }, [autoFocus]);

  if (!editing) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
        <div
          onClick={e => {
            if (locked) return;
            e.stopPropagation();
            setEditing(true);
          }}
          title={title}
          style={{
            fontFamily:   "'JetBrains Mono', monospace",
            fontSize,
            fontWeight,
            color,
            whiteSpace:   wrap ? 'normal'   : 'nowrap',
            overflow:     wrap ? 'visible'  : 'hidden',
            textOverflow: wrap ? 'clip'     : 'ellipsis',
            wordBreak:    wrap ? 'break-all' : undefined,
            lineHeight:   1.4,
            cursor:       locked ? 'default' : 'text',
            userSelect:   'none',
            flex:         1,
            minWidth:     0,
          }}
        >
          {value}
        </div>
        {showDirtyBadge && (
          <div style={{
            width:        6,
            height:       6,
            borderRadius: '50%',
            background:   'var(--seed-primary)',
            flexShrink:   0,
          }} />
        )}
      </div>
    );
  }

  if (suggestions && suggestions.length > 0) {
    const finish = (v: string) => { if (v !== value) { onCommit(v); } setEditing(false); };
    return (
      <AutocompleteInput
        className="token-field-input"
        style={{ fontSize, fontWeight, color }}
        value={draft}
        onChange={setDraft}
        suggestions={suggestions}
        autoFocus
        selectOnFocus
        onCommit={finish}
        onCancel={() => { setDraft(value); setEditing(false); onCancel?.(); }}
      />
    );
  }

  return (
    <input
      ref={inputRef}
      // The field only exists while it is being edited, so it takes the focus as it appears.
      autoFocus
      className="token-field-input"
      style={{ fontSize, fontWeight, color }}
      value={draft}
      placeholder={placeholder}
      onChange={e => setDraft(e.target.value)}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          if (creating && !draft.trim()) { return; }
          onCommit(draft); setEditing(false);
        } else if (e.key === 'Escape') { setDraft(value); setEditing(false); onCancel?.(); }
      }}
      onBlur={() => {
        if (creating && (!draft.trim() || draft === value)) { setEditing(false); onCancel?.(); return; }
        if (draft !== value) onCommit(draft);
        setEditing(false);
      }}
      onClick={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
    />
  );
}

/** The file field of a token being created. Mounted only once that field is due, so it starts from the file offered. */
function DraftFileField({ field, onCancel }: { field: NonNullable<TokenNodeData['fileField']>; onCancel?: () => void }) {
  const [value, setValue] = useState(field.value);
  const suggestions = useMemo(() => field.files.map(f => ({ insert: f })), [field.files]);
  return (
    <div className="token-file-field">
      <FileText size={10} strokeWidth={1.5} aria-hidden="true" />
      <AutocompleteInput
        mode="path"
        className="token-field-input"
        style={{ fontSize: 11, fontWeight: 500, color: 'var(--node-value-color)' }}
        ariaLabel={fileCopy.label}
        value={value}
        onChange={setValue}
        suggestions={suggestions}
        autoFocus
        selectOnFocus
        onCommit={field.onCommit}
        onCancel={onCancel ?? (() => undefined)}
      />
    </div>
  );
}

// ── VarCanvasNode ──────────────────────────────────────────────────────────

export function VarCanvasNode({ data, selected }: NodeProps<Node<TokenNodeData>>) {
  const displayName  = data.displayName ?? data.name.replace(/^--/, '');
  // Like the fields, the swatch selects rather than edits while a modifier is held or several cards are selected.
  const editColour   = data.editingLocked || data.isDraft ? undefined : data.onEditColour;
  const isReference  = data.level > 0 && data.refs.length > 0;
  const refName      = data.displayRef ?? data.refs[0]?.replace(/^--/, '');

  const displayValue = isReference ? `→ ${refName}` : data.rawValue;
  const valueColor   = refColor(isReference ? data.level : 0);
  const nameColor    = selected ? 'var(--node-name-selected)' : 'var(--node-name-color)';

  return (
    <>
      {data.level > 0 && !data.isDraft && (
        <Connector type="target" id="target" />
      )}

      {/* Nodes confing */}
      <BaseNode style={{
        display:              'flex',
        flexDirection:        'row',
        alignItems:           'center',
        width:                data.cardWidth ?? 240,
        minHeight:            52,
        padding:              'var(--nodes-padding-v) var(--nodes-padding-h)',
        gap:                  'var(--nodes-gap)',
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

        {/* Color swatch / type icon. A String (VAR-174) is text content, so it
            gets a quote mark rather than a type glyph or an empty swatch. */}
        {data.glyph === 'number' ? (
          <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--node-value-color)' }}>
            <Sigma size={14} strokeWidth={1.5} aria-label="Number" />
          </div>
        ) : data.dtcgType === 'string' ? (
          <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--node-value-color)' }}>
            <Quote size={14} strokeWidth={1.5} aria-label="Text" />
          </div>
        ) : data.type === 'text' ? (
          // Font / text tokens show the "Aa" specimen rather than a generic
          // glyph. A stand-in until we decide whether the sample renders the
          // token's own typeface live.
          <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--node-value-color)' }}>
            <TokenSampleText size={12} />
          </div>
        ) : data.type === 'spacing' ? (
          <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--node-value-color)' }}>
            <MoveVertical size={14} strokeWidth={1.5} />
          </div>
        ) : (
          <div
            // nopan: React Flow would also take the double-click as a zoom. The card still drags by it.
            className={editColour ? 'token-card__swatch nopan' : 'token-card__swatch'}
            title={editColour ? swatchCopy.hint : undefined}
            onDoubleClick={editColour ? e => { e.stopPropagation(); editColour(); } : undefined}
            style={{
            width:        24,
            height:       24,
            borderRadius: '50%',
            flexShrink:   0,
            overflow:     'hidden',
            ...(data.sampleColor ? CHECKER : {}),
            border:       data.sampleColor
              ? '2px solid var(--node-swatch-border)'
              : '1.5px solid var(--node-card-border)',
          }}>
            {data.sampleColor && (
              <div style={{ width: '100%', height: '100%', background: data.sampleColor }} />
            )}
          </div>
        )}

        {data.isPinned && (
          <Pin
            className="token-card__pin"
            aria-label="Pinned to the canvas"
            size={10}
            strokeWidth={1.5}
            style={{ position: 'absolute', top: 'var(--space2-4)', right: 'var(--space2-4)', color: 'var(--seed-primary)' }}
          />
        )}

        {/* Name + value */}
        <div style={{
          flex:           1,
          minWidth:       0,
          display:        'flex',
          flexDirection:  'column',
          justifyContent: 'center',
          gap:            'var(--space2-4)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space2-4)', minWidth: 0 }}>
            <EditableField
              value={displayName}
              fontSize={14}
              fontWeight={500}
              color={nameColor}
              locked={data.editingLocked}
              autoFocus={data.autoFocusName}
              creating={data.isDraft}
              onCancel={data.onCancelDraft}
              placeholder={data.isDraft ? newToken.namePlaceholder : undefined}
              onCommit={newVal => data.onFieldChange?.('name', `--${newVal}`)}
            />
            {data.variantChips?.map(label => (
              <Chip key={label} label={label} title={data.inheritedIn ? variantChip.inheritedTitle : variantChip.title(label)} />
            ))}
          </div>
          <EditableField
            value={displayValue}
            fontSize={11}
            fontWeight={500}
            color={valueColor}
            showDirtyBadge={data.isDirty}
            locked={data.editingLocked}
            autoFocus={data.autoFocusValue}
            creating={data.isDraft}
            onCancel={data.onCancelDraft}
            suggestions={isReference || data.isDraft ? undefined : data.valueSuggestions}
            title={data.dtcgType === 'string' ? data.rawValue : undefined}
            onCommit={newVal => data.onFieldChange?.('value', newVal)}
          />
          {data.fileField && <DraftFileField field={data.fileField} onCancel={data.onCancelDraft} />}
        </div>
      </BaseNode>

      {!data.isDraft && <Connector type="source" id="source" />}
    </>
  );
}
