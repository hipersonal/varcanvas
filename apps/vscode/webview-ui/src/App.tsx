import { useEffect, useState, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { ArrowDownUp, ArrowUpCircle, ArrowDownCircle, ArrowLeftCircle, ArrowRightCircle, GitFork, Layers, RotateCcw, Square, Palette, Ruler, Trash2, Repeat, Type as TypeIcon, Ungroup, FolderPlus, Sparkles, Quote, Copy, Pipette, Pin, PinOff, Hash, Timer, Spline, ToggleLeft, Component, SquareFunction, Blend } from 'lucide-react';
import {
  ReactFlow,
  Background,
  Controls,
  useViewport,
  useNodesState,
  useEdgesState,
  addEdge,
  reconnectEdge,
  type Node,
  type Edge,
  type Connection,
  type OnSelectionChangeParams,
  type ReactFlowInstance,
  type FinalConnectionState,
} from '@xyflow/react';

import { Header } from './components/Header';
import { EDGE_GAP, FloatingToolbar } from './components/FloatingToolbar';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { BottomBar } from './components/BottomBar';
import { VarCanvasNode, type TokenNodeData } from './components/VarCanvasNode';
import { BezierConnectorEdge, type EdgeData } from './components/BezierConnectorEdge';
import { PREVIEW_PANEL_WIDTH, TokenPreviewPanel, previewWidthAfter } from './components/TokenPreviewPanel';
import { ColumnLabelContent } from './components/ColumnLabelNode';
import { GripHandle } from './components/GripHandle';
import { NewTokenButton } from './components/NewTokenButton';
import { CanvasCorner } from './components/CanvasCorner';
import { ZoomResetButton } from './components/ZoomResetButton';
import { Modal, ModalFooter } from './components/Modal';
import { StartupModal, type SourceOfTruth } from './components/StartupModal';
import { ColourRampModal, type RampUsed, type RegenerateTarget } from './components/ColourRampModal';
import { isVsCodeHost, vscode } from './utils/vscodeApi';
import { cssFunctionCopy } from './utils/cssFunctionCopy';
import { CssFunctionModal } from './components/CssFunctionModal';
import { ColorModifierModal } from './components/ColorModifierModal';
import { colorModifierCopy } from './utils/colorModifierCopy';
import { isTypingTarget } from './utils/pinKey';
import { SPACE_PAN_CLASS, isSpacePanKey } from './utils/spacePan';
import { buildRamp, inferRampParams, withSetSteps, type RampParams } from './utils/rampParams';
import { rampToast } from './utils/rampCopy';
import { ColourEditModal, type ColourEditTarget } from './components/ColourEditModal';
import { isValidColor, toHex, type RampStep } from './utils/color';
import { CATEGORIES, categoryCounts, categoryOfSet, categoryOfToken, inAnyCategory, nextCategorySelection, type CategoryId } from './utils/categories';
import { useSidebarLayout } from './utils/sidebarLayout';
import { clampMaxZoom, maxZoomScale } from './utils/zoomPreference';
import { ClampZoom } from './components/ClampZoom';
import { PreferencesModal } from './components/PreferencesModal';
import { sidebarCopy } from './utils/sidebarCopy';
import { REMAP_CATEGORIES, type RemapCategory } from '../../src/lib/remap';
import { SpacingScaleModal, type SpacingRegenerateTarget } from './components/SpacingScaleModal';
import { FilesManagerModal } from './components/FilesManagerModal';
import { EMPTY_SCOPE, hasScope, type FileScope } from './utils/fileScope';
import { folderPath } from './utils/filePath';
import { GHOST_OPACITY, withGhostsHidden } from './utils/ghosts';
import { buildVariants, nextVariantSelection, pruneSelection, themeVariantId } from '../../src/lib/variants';
import { onePerName, projectCollections, projectTokens, variantCardId, variantChipsOf, withVariantRows } from './utils/variantView';
import { variantChip } from './utils/variantCopy';
import { referenceLink } from './utils/referenceCopy';
import { pinToken, renamePin, togglePins, withPinned, withPinnedSets } from './utils/newTokenPin';
import { pinMenu, pinToast } from './utils/pinCopy';
import { isPinKey } from './utils/pinKey';
import { FileGroupNode, type FileGroupNodeData } from './components/FileGroupNode';
import {
  FILE_GROUP_COLLAPSED_SLOT, FILE_GROUP_FOOTER_H, FILE_GROUP_HEADER_H, MULTIPLE_FILES,
  findColumnSlot, layoutColumn, neighboursOf, type GroupBlock, type Grouping,
} from './utils/columnRows';
import {
  fileKeyOfCard, foldedInto, groupNodeId, groupNodes, withChained, groupedBottom, groupStateKey, groupsToOpen, namesOfCard, positionOfCard, tokensPerFile,
} from './utils/fileGroupView';
import { fileGroupCopy } from './utils/fileGroupCopy';
import { drawnImports, importChainEdges, type ChainGroup } from './utils/importChains';
import { ImportChainEdge } from './components/ImportChainEdge';
import { PATH_DISPLAY_CYCLE, type PathDisplay } from './utils/filePath';
import { newToken as newTokenCopy } from './utils/newTokenCopy';
import { bridgeToken as bridgeCopy, fileField as fileCopy } from './utils/edgeCopy';
import { pickColumnTargetFile } from '../../src/lib/columnFile';
import { resolveNewTokenValue } from '../../src/tokenParser';
import { formatSpacingValue, type SpacingUnit } from './utils/spacing';
import { Menu, type MenuItem, type MenuSection } from './components/Menu';
import { ToastContainer, useToast } from './components/Toast';
import { FieldEditMenu } from './components/FieldEditMenu';
import { CollectionNode, type CollectionNodeData } from './components/CollectionNode';
import { ModeSetNode, type ModeSetNodeData } from './components/ModeSetNode';
import { withModeSets } from './utils/modeSets';
import { liveGeneratorWork, seedColourFor, seedHexOf, seedReadsSet } from './utils/liveGenerators';
import { modeSetCopy } from './utils/modeSetCopy';
import { CompositeNode, compositeHeight, partTargetId, type CompositeNodeData, type CompositePart } from './components/CompositeNode';
import { compositeOf } from './utils/composites';
import { resolveColor, resolveEntryColor } from './utils/tokenColor';
import { rampTargetOf, spacingTargetOf } from './utils/generatorTargets';
import { buildTokenLookup } from './utils/tokenLookup';
import {
  CARD_WIDTH_DEFAULT, CARD_WIDTH_MAX, CARD_WIDTH_MIN, COL_GUTTER, COL_LABEL_Y, COL_WIDTH, COLL_GAP, CONVERTER_W_MIN,
  ROW_HEIGHT, columnAtX, columnBottoms, newCardTop, deriveYPositions, findDropCollectionId, findSlot, layoutYPositions,
  seedPositions, slotHeight, followVariantCards,
} from './utils/columnLayout';
import { aboveLines, buildEdges, converterNodeId, groupZ, raiseSelected, type DrawnConverter, type DrawnGenerator } from './utils/buildEdges';
import { CONVERTER_W, layoutColumns as computeColumnLayout, layoutColumnsWithGroups, stackConverters, type ColumnBox } from './utils/columnLayout';
import {
  CONVERTER_COLUMN_TITLE, CONVERTER_LABEL, converterCreate, converterMenu, converterStatusLine, converterToast, generatorToast,
  setLinkToast, writtenByCaption,
} from './utils/converterCopy';
import { newConverterId, refOfCard, type ConverterView, type SetRef } from '../../src/lib/converters';
import { uniqueCopyName } from './utils/tokenNames';
import { nextFileSelection, selectedFilesLabel } from './utils/fileSelection';
import { buildSuggestionIndex, suggestKindForToken } from './utils/valueSuggestions';
import { checkFontWeight } from '../../src/lib/font';
import { ColumnSeparator } from './components/ColumnSeparator';
import { ConverterNode, type ConverterNodeData } from './components/ConverterNode';
import type { SortMode, TokenEntry, CollectionEntry, TokenGraph } from './types';
import { DEFAULT_SORT_MODE } from './types';
import type { ColumnLabelData } from './components/ColumnLabelNode';
import { loadFallbackTokenGraph } from './utils/tokenLoader';
import { canJoin, pairSetMembers } from './utils/connectionRules';
import { commitChips, popChip, removeChip, searchTerms as termsOf, setMatches, tokenMatches } from './utils/tokenSearch';
import { buildColumnOrder, pinToTop, TYPE_ORDER, type FilePlacement } from './utils/columnOrder';
import { canLinkTypes, extractRefs, inferTokenType, resolveType } from './utils/tokenMeta';
import {
  chainFilterStateAt, chainFilterStepOf, isChainFilterHotkey, isChainFilterLockHotkey, isolationToast, nextChainFilterStep,
} from './utils/chainFilter';
import { reorderBlockWithHidden, visibleOrder } from './utils/ghosts';
import { blockTop, orderBlock, splitBlock, stackTops, type DragMember } from './utils/dragBlock';
import {
  applyLevels, displayedLevels, planLevels, remapColumns,
  type ColumnAction, type LevelChange,
} from './utils/columnOps';
import {
  ROLE_DEPTH, effectiveRole, newColumnId, patchColumn, reconcileColumns, roleOfTitle, sortColumns, tierRank, tiersOf,
  type ColumnRecord, type ColumnRole,
} from '../../src/lib/columns';
import { planColumnAction } from './utils/columnPlan';
import { placeLevels, placementKey } from './utils/columnPlacement';
import { swatchCopy } from './utils/cardCopy';

/**
 * A token whose colour the Edit colour modal can change: a literal colour. A reference has
 * no colour of its own to edit; a composite's value is not a colour at all.
 */
function canEditColour(t: Pick<TokenEntry, 'type' | 'refs' | 'rawValue'> | undefined): boolean {
  return !!t && t.type === 'color' && (!t.refs || t.refs.length === 0) && isValidColor(t.rawValue);
}

/** An individual token on the canvas — an ordinary card, or a composite (VAR-160) drawn per parameter. */
/** The file with the most tokens in it: where a new token goes when its column has no file of its own. */
function mostUsedFile(tokens: readonly { file: string }[]): string | undefined {
  const counts = new Map<string, number>();
  for (const t of tokens) { counts.set(t.file, (counts.get(t.file) ?? 0) + 1); }
  let best: string | undefined;
  for (const [file, n] of counts) { if (n > (counts.get(best ?? '') ?? 0)) { best = file; } }
  return best;
}

function isTokenNode(n: { type?: string }): boolean {
  return n.type === 'tokenNode' || n.type === 'compositeNode' || n.type === 'modeSetNode';
}

/**
 * The token a card stands for. A card drawn for one of a token's other variants has an
 * id of its own, but it is that token: selecting it, hiding it or acting on it is
 * about the token's name.
 */
function tokenNameOf(n: { id: string; data?: unknown }): string {
  return (n.data as { variantOf?: string } | undefined)?.variantOf ?? n.id;
}

// First-run persistence key for the browser dev host (VS Code uses the
// extension sidecar instead — see the 'setupState' message).
const SETUP_LS_KEY = 'varcanvas.sourceMode';

// TokenEntry, CollectionEntry, TokenGraph are imported from ./types

/** A token being created: filled in on its card, written to the files only once complete. */
interface NewTokenDraft {
  /** What `createSingleToken` is sent with, bar the name and value the draft collects. */
  payload: Record<string, unknown>;
  /** The column's rank, i.e. where the card is drawn. */
  level:   number;
  name:    string;
  value:   string;
  /** Name, then value, then the file it is saved in. A bridge is given its value, so it skips that one. */
  stage:   'name' | 'value' | 'file';
  /** The file offered (and, once Enter is pressed on it, written to). */
  file:    string;
  /** Set when the token goes between two others: what it links to, and what then links to it. */
  bridge?: { source: string; target: string };
  /** Bumped when a name is refused, so the card remounts with the name field open again. */
  attempt: number;
}
const DRAFT_NODE_ID = '__new-token-draft';

type HistoryEntry =
  | { kind: 'field';  tokenName: string; field: 'name' | 'value'; oldValue: string; newValue: string; selector?: string; theme?: string }
  // Token deletion: carries everything needed to restore it in place.
  | { kind: 'delete'; token: TokenEntry; anchorName?: string }
  // "Duplicate token": `token` is the copy, placed right after `sourceName`.
  | { kind: 'duplicate'; token: TokenEntry; sourceName: string }
  // Whole-array deletion: members in file order + the decl preceding the block.
  | { kind: 'deleteArray'; tokens: TokenEntry[]; collection: CollectionEntry; anchorName?: string }
  // Bulk deletion of an arbitrary multi-selection: tokens are grouped into
  // contiguous per-file runs (each anchored to its nearest surviving
  // predecessor) so restoring each run as one batch reproduces the exact
  // original order and position, even when the selection spans files/columns.
  | { kind: 'deleteBulk'; runs: Array<{ file: string; tokens: TokenEntry[]; anchorName?: string }> }
  // Tier-override change from Promote/Demote/Reset — for one token, a whole
  // array, or an arbitrary multi-selection. oldLevel/newLevel are undefined
  // when no override was/is active (the token reverts to its structural
  // level). Unlike deletes/renames, promote actions have no local optimistic
  // echo — the extension recomputes and re-pushes the graph — so Undo/Redo
  // here just re-sends the inverse message and waits for that round-trip.
  | { kind: 'promote'; changes: Array<{ tokenName: string; oldLevel?: number; newLevel?: number }> }
  // Column move/merge from the header's More menu: the tier-override changes
  // plus the per-column view state on either side, so Undo puts the titles,
  // sort criteria, widths and explicit order back along with the tokens.
  // `revert` holds each token's column before the change, for the local echo on
  // Undo — `oldLevel` is only the prior override, undefined for most tokens.
  | { kind: 'column'; changes: LevelChange[]; revert: LevelChange[]; before: ColumnViewState; after: ColumnViewState }
  // A composite field kept beside the CSS value (a font's letterSpacing, VAR-159).
  | { kind: 'compositeField'; tokenName: string; field: string; oldValue: string; newValue: string }
  // A converter stopped being tracked, or its link was paused or resumed (VAR-166).
  // Like a tier change there is no local echo: the host re-pushes the graph.
  | { kind: 'converter'; id: string; change: 'create' | 'untrack' | 'pause' | 'resume'; displaced?: DisplacedOutput }
  // A set was attached to (or taken off) one end of a converter. Attaching an
  // output takes it from the converter that wrote it, which `displaced` remembers.
  | { kind: 'converterEnd'; id: string; end: 'source' | 'target'; from: SetRef | null; to: SetRef | null; displaced?: DisplacedOutput }
  // "Clear all pins": the names that were pinned. Undo pins exactly these again, Redo clears them;
  // pins added meanwhile are left alone, so the entry never overwrites a later pin.
  | { kind: 'pins'; names: string[] }
  // A set member deleted or unlinked from the panel. The host recorded each file's
  // text before and after, and puts it back: no local echo, the graph is re-pushed.
  | { kind: 'fileOp'; opId: string };

/** The converter that lost its output to another, and the set it had. */
type DisplacedOutput = { id: string; ref: SetRef };

/**
 * Everything the view keeps per column, snapshotted around a column move,
 * merge or insert so Undo can put it back: the column list itself (titles,
 * widths, sort criteria and folders live on the records) and each column's
 * explicit order, which is filed by level because it follows the tokens.
 */
interface ColumnViewState {
  columns: ColumnRecord[];
  order:   Map<number, string[]>;
}

/** Default titles for the first three tier columns of a fresh canvas. */
const LEVEL_LABELS = ['Primitives', 'Semantic', 'Components'];

/** Set (defined level) or remove (undefined) a token's tier override. Shared
 *  by the forward Promote/Demote/Reset actions and by Undo/Redo inverting them. */
function postTierLevel(tokenName: string, level: number | undefined): void {
  if (level === undefined) {
    vscode?.postMessage({ type: 'removeOverride', tokenName });
  } else {
    vscode?.postMessage({ type: 'promoteToken', tokenName, targetLevel: level });
  }
}

/** Many tier overrides in one message — one graph push for a whole column. */
function postTierLevels(changes: LevelChange[], side: 'oldLevel' | 'newLevel'): void {
  vscode?.postMessage({
    type:    'setTierLevels',
    changes: changes.map(c => ({ tokenName: c.tokenName, level: c[side] ?? null })),
  });
}

/**
 * Apply one token edit to the whole graph — individual tokens AND collection
 * members. Value edits re-derive refs + type; renames also rewrite every
 * consumer's var(--old) → var(--new) so each reference updates individually,
 * mirroring what the extension writes to disk.
 */
function applyTokenEdit(
  g: TokenGraph,
  tokenName: string,
  field: 'name' | 'value',
  newValue: string,
  /** The declaration a value edit is for, when it is not the row's own (VAR-202). */
  selector?: string,
): TokenGraph {
  // Lookup so a ref-only value edit (`var(--something)`) can inherit its
  // resolved type from the primitive it points to, instead of guessing from
  // its own name — see resolveType in utils/tokenMeta.ts for why the name
  // guess is unreliable for tokens that are just a reference.
  const lookup = new Map<string, TokenEntry>(g.tokens.map(t => [t.name, t]));
  for (const c of g.collections) { for (const t of c.tokens) { lookup.set(t.name, t); } }

  const applyEdit = (t: TokenEntry): TokenEntry => {
    if (t.name === tokenName) {
      if (field === 'value' && selector !== undefined && t.selector !== selector) {
        // A variant's declaration of this token: only that one changes.
        return t.otherDecls?.some(d => d.selector === selector)
          ? { ...t, otherDecls: t.otherDecls.map(d => (d.selector === selector ? { ...d, rawValue: newValue } : d)) }
          : t;
      }
      if (field === 'value') {
        const refs = extractRefs(newValue);
        lookup.set(t.name, { ...t, rawValue: newValue, refs }); // resolveType must see the NEW refs
        const type = refs.length > 0
          ? resolveType(t.name, lookup) ?? inferTokenType(t.name, newValue)
          : inferTokenType(t.name, newValue);
        return { ...t, rawValue: newValue, refs, type };
      }
      return { ...t, name: newValue, type: inferTokenType(newValue, t.rawValue) };
    }
    if (field === 'name' && t.refs.includes(tokenName)) {
      const esc = tokenName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rewritten = t.rawValue.replace(
        new RegExp(`var\\(\\s*${esc}(?=\\s*[,)])`, 'g'),
        `var(${newValue}`,
      );
      return { ...t, rawValue: rewritten, refs: extractRefs(rewritten) };
    }
    return t;
  };
  return {
    ...g,
    tokens:      g.tokens.map(applyEdit),
    collections: g.collections.map(c => ({ ...c, tokens: c.tokens.map(applyEdit) })),
  };
}

// ── Token type remap options (contextual "Remap as…" submenu) ─────────────────
// Every category of the sidebar a token can be in, in the sidebar's order and under
// its names (see src/lib/remap.ts for what each stands for).

const REMAP_ICONS: Record<RemapCategory, ReactNode> = {
  color:     <Palette size={14} strokeWidth={1.5} />,
  numerical: <Hash size={14} strokeWidth={1.5} />,
  spacing:   <Ruler size={14} strokeWidth={1.5} />,
  timing:    <Timer size={14} strokeWidth={1.5} />,
  font:      <TypeIcon size={14} strokeWidth={1.5} />,
  string:    <Quote size={14} strokeWidth={1.5} />,
  composite: <Component size={14} strokeWidth={1.5} />,
  effects:   <Sparkles size={14} strokeWidth={1.5} />,
  animation: <Spline size={14} strokeWidth={1.5} />,
  boolean:   <ToggleLeft size={14} strokeWidth={1.5} />,
};

const TOKEN_TYPE_OPTIONS = REMAP_CATEGORIES.map(value => ({
  value, label: CATEGORIES.find(c => c.id === value)?.label ?? value, icon: REMAP_ICONS[value],
}));

// ── Layout constants ──────────────────────────────────────────────────────────

// Initial viewport: the header starts EDGE_GAP (the floating toolbar's own distance from
// the pane edge) below the top. The pan limit leaves another 32px of slack above that.
// Both follow COL_LABEL_Y.
const DEFAULT_VIEWPORT_Y  = -COL_LABEL_Y + EDGE_GAP;
const TRANSLATE_EXTENT_Y  = COL_LABEL_Y - EDGE_GAP - 32;

// ── Resizable columns ─────────────────────────────────────────────────────────
// A column's pitch = its card width + the fixed gutter (see utils/columnLayout.ts).

// VAR-31: how far a card must be dragged sideways before the gesture counts as
// a tier change rather than a wobble while reordering. Below it the card stays
// locked to its own column, so the common vertical drag is never hijacked.
// Exposed in Preferences because the right distance depends on pointer, zoom and
// how wide the user has made their columns.
const XDRAG_SNAP_DEFAULT = 100;   // px
const XDRAG_SNAP_MIN     = 20;
const XDRAG_SNAP_MAX     = 400;
const XDRAG_SNAP_KEY     = 'varcanvas.xdragSnapTolerance';
const MAX_ZOOM_KEY       = 'varcanvas.maxZoom';
/** Preferences: draw a token's variants (light/dark, themes, breakpoints) as one card (see utils/modeSets.ts). */
const GROUP_MODES_KEY    = 'varcanvas.groupModes';

/** Read the stored snap distance; storage can be unavailable or hold junk. */
function readSnapTolerance(): number {
  try {
    const raw = Number(localStorage.getItem(XDRAG_SNAP_KEY));
    if (Number.isFinite(raw) && raw >= XDRAG_SNAP_MIN && raw <= XDRAG_SNAP_MAX) { return raw; }
  } catch { /* no storage — the default is fine */ }
  return XDRAG_SNAP_DEFAULT;
}

/** Read the stored grouping choice; on unless it was turned off. */
function readGroupModes(): boolean {
  try { return localStorage.getItem(GROUP_MODES_KEY) !== 'false'; } catch { return true; }
}

/**
 * Send the host the message that undoes or redoes a converter change (VAR-166).
 * What `change` names is what was done: undoing an untrack tracks it again.
 */
/** Attach a set to one end of a converter, or take the end clear (`null`). */
function postConverterEnd(id: string, end: 'source' | 'target', set: SetRef | null) {
  vscode?.postMessage({ type: 'attachConverterEnd', id, end, set });
}

function postConverterChange(id: string, change: 'create' | 'untrack' | 'pause' | 'resume', direction: 'undo' | 'redo') {
  const forward = direction === 'redo';
  if (change === 'untrack' || change === 'create') {
    // Creating is the opposite of untracking: its undo stops tracking, its redo brings the link back.
    const track = (change === 'untrack') !== forward;
    vscode?.postMessage({ type: track ? 'trackConverter' : 'untrackConverter', id });
    return;
  }
  // Pausing then undoing resumes; resuming then undoing pauses.
  const paused = (change === 'pause') === forward;
  vscode?.postMessage({ type: 'pauseConverter', id, paused });
}

// ── RF type registries (module-level so they're never recreated) ──────────────

const nodeTypes = {
  tokenNode:      VarCanvasNode,
  collectionNode: CollectionNode,
  modeSetNode:   ModeSetNode,
  compositeNode:  CompositeNode,
  converterNode:  ConverterNode,
  fileGroupNode:  FileGroupNode,
};
const edgeTypes = { bezierConnector: BezierConnectorEdge, importChain: ImportChainEdge };

// Stable "no ghosting" result — referential identity prevents effect re-runs
// while the highlight-dependencies toggle is off.
const EMPTY_GHOSTS: { ghostIds: Set<string> | null; hiddenIds: Set<string> | null } =
  { ghostIds: null, hiddenIds: null };

// ── Color resolution ── moved to utils/tokenColor.ts ─────────────────────────

/**
 * The literal a token ends up as, following a chain of pure aliases
 * (`var(--a)` → `var(--b)` → `12px`). Unbinding a composite parameter
 * (VAR-160) writes this in place of the reference, so the shadow looks the
 * same afterwards — only the link is gone.
 */
function resolveLiteral(tokenName: string, tokenMap: Map<string, TokenEntry>, depth = 0): string | undefined {
  if (depth > 8) { return undefined; }
  const entry = tokenMap.get(tokenName);
  if (!entry) { return undefined; }
  const raw = entry.rawValue.trim();
  const alias = /^var\(\s*(--[\w-]+)\s*\)$/.exec(raw);
  if (alias) { return resolveLiteral(alias[1], tokenMap, depth + 1); }
  return entry.refs.length === 0 ? raw : undefined;
}

/** The graph with `copy` inserted directly after `sourceName` (at the end if it's gone). */
function withTokenAfter(g: TokenGraph, sourceName: string, copy: TokenEntry): TokenGraph {
  const tokens = g.tokens.filter(t => t.name !== copy.name);
  const at = tokens.findIndex(t => t.name === sourceName);
  tokens.splice(at === -1 ? tokens.length : at + 1, 0, copy);
  return { ...g, tokens };
}

/** The graph with one token's side field set (an empty value removes it). */
function withCompositeField(g: TokenGraph, tokenName: string, field: string, value: string): TokenGraph {
  return {
    ...g,
    tokens: g.tokens.map(t => {
      if (t.name !== tokenName) { return t; }
      const fields = { ...(t.compositeFields ?? {}) };
      if (value === '') { delete fields[field]; } else { fields[field] = value; }
      return { ...t, compositeFields: fields };
    }),
  };
}

/** The composite parameter a handle belongs to, when it is one (`part-blur` → `blur`). */
function compositePartRole(node: { type?: string }, handle: string | null | undefined): string | null {
  if (node.type !== 'compositeNode' || !handle) { return null; }
  const m = /^part-(.+)$/.exec(handle);
  return m && !m[1].endsWith('-out') ? m[1] : null;
}

/**
 * One parameter of a composite token changed, worked out against `rawValue`
 * (the token's own unless an earlier edit in the same gesture changed it).
 * Either a new CSS value for the token, a side field (a font's JSON-only
 * letterSpacing), or the reason the value was refused.
 */
type CompositeEditResult =
  | { kind: 'value'; value: string }
  | { kind: 'field'; value: string }
  | { kind: 'error'; reason: string };

function compositeEdit(token: TokenEntry, role: string, value: string, rawValue = token.rawValue): CompositeEditResult {
  const model = compositeOf({ ...token, rawValue });
  if (!model) { return { kind: 'error', reason: `${token.name} is not a composite.` }; }
  const checked = model.check(role, value);
  if (!checked.ok) { return { kind: 'error', reason: checked.reason }; }
  if (model.isSideField(role)) { return { kind: 'field', value: checked.value }; }
  const next = model.withPart(role, checked.value);
  return next === null ? { kind: 'error', reason: `${role} can't be set on ${token.name}.` } : { kind: 'value', value: next };
}

/** TOK-36 for one parameter: a colour on a colour row, a size on a size row. */
function compositeAccepts(token: TokenEntry | undefined, role: string, sourceType: string | undefined): boolean {
  const model = token ? compositeOf(token) : null;
  return !model || model.accepts(role, sourceType as 'color' | 'text' | 'spacing' | undefined);
}

/** The generator that writes a set, if one was recorded for it (VAR-33). */
function generatorOf(converters: ConverterView[] | undefined, cardId: string): ConverterView | undefined {
  return converters?.find(v => v.kind === 'generator' && v.targetId === cardId);
}

/** Regenerate a colour set; `generator` says how, so the extension can keep it with the set. */
function postRegenerate(prefix: string, ramp: RampStep[], generator: Record<string, unknown>, live = false) {
  vscode?.postMessage({
    type:   'regenerateShades',
    prefix,
    tokens: ramp.map(s => ({ step: s.step, hex: s.hex })),
    generator,
    // Nobody asked: the seed moved. The host counts these, and stops a set that keeps being rewritten.
    ...(live ? { live: true } : {}),
  });
}

// ── Graph builders ────────────────────────────────────────────────────────────

function buildNodes(
  tokens: TokenEntry[],
  tokenMap: Map<string, TokenEntry>,
  columnOrder: Map<number, string[]>,
  onFieldChange: (tokenName: string, field: 'name' | 'value', newValue: string) => void,
  sortModeOf: (level: number) => SortMode,
  activeFiles?: Set<string>,
  dirtyTokens?: Set<string>,
): Node<TokenNodeData>[] {
  const placed = seedPositions(tokens, columnOrder, sortModeOf);

  return tokens.map(t => {
    const dimmed = activeFiles && activeFiles.size > 0 && !activeFiles.has(t.file);
    return {
      id:   t.name,
      type: 'tokenNode',
      position: placed.get(t.name)!,
      style: dimmed ? { opacity: 0.25, pointerEvents: 'none' as const } : undefined,
      data: {
        ...t,
        sampleColor:   resolveColor(t.name, tokenMap),
        isDirty:       dirtyTokens?.has(t.name) ?? false,
        onFieldChange: (field: 'name' | 'value', newValue: string) =>
          onFieldChange(t.name, field, newValue),
      },
    };
  });
}

// Tokens loaded externally from /tokens/fallback.json via tokenLoader.ts

// ── NewTokenOverlay — HTML overlay, NOT a React Flow node ─────────────────────
// Renders two "+ New token" buttons per column (above first token, below last token).
// Using useViewport (must be inside <ReactFlow>) to convert canvas→screen coordinates
// so the buttons track with pan and zoom without entering the sortable node graph.

const OVERLAY_TOP_CANVAS_Y = -37;   // button (font-body2 line height, 21px) + var(--spacing-16) gap above first card at y=0

function NewTokenOverlay({
  onNewToken,
  bottomYByLevel,
  maxLevel,
  colX,
  cardWidthOf,
  foldedLevels,
}: {
  onNewToken:     (level: number, e: React.MouseEvent) => void;
  bottomYByLevel: Map<number, number>;
  maxLevel:       number;
  colX:           number[];
  cardWidthOf:    (level: number) => number;
  /** Collapsed columns, which draw no cards and so take no new one. */
  foldedLevels:   ReadonlySet<number>;
}) {
  const { x: vpX, y: vpY, zoom } = useViewport();

  // Each button is placed at its screen position and scaled by the zoom as one
  // unit, the way the cards are, so it keeps its proportions at every zoom.
  // The layer and slot styles (z-index, pointer events) are in NewTokenButton.css.
  return (
    <div className="new-token-overlay">
      {Array.from({ length: maxLevel + 1 }, (_, level) => level).filter(level => !foldedLevels.has(level)).flatMap(level => {
        const screenX       = vpX + (colX[level] ?? level * COL_WIDTH) * zoom;
        const topScreenY    = vpY + OVERLAY_TOP_CANVAS_Y * zoom;
        const bottomCanvasY = (bottomYByLevel.get(level) ?? ROW_HEIGHT) + COLL_GAP; // COLL_GAP = 16px below last card
        const bottomScreenY = vpY + bottomCanvasY * zoom;

        return (['top', 'bottom'] as const).map(pos => (
          <div
            key={`ntb-${pos}-${level}`}
            className={`new-token-overlay__slot new-token-overlay__slot--${pos}`}
            data-new-token-level={level}
            style={{ left: screenX, top: pos === 'top' ? topScreenY : bottomScreenY, transform: `scale(${zoom})` }}
          >
            <NewTokenButton
              id={`ta-new-token-${pos}-${level}`}
              width={cardWidthOf(level)}
              label={pos === 'top' ? 'New token at the top of the column' : 'New token at the bottom of the column'}
              onClick={e => onNewToken(level, e)}
            />
          </div>
        ));
      })}
    </div>
  );
}

// ── ColumnHeaderOverlay — headers that stay at the top ────────────────────────
//
// Each header follows its column sideways (pan and zoom) but not vertically:
// once scrolling would carry it above where it rests, it holds there. A band
// the width of the pane then covers the cards passing beneath, and the gap
// above the headers, so nothing shows through. Drawn in an
// overlay rather than as nodes because a node's Y is canvas space, which
// scrolls.

const HEADER_HEIGHT = 54;                            // ColumnHeader: 38 content + 2 × 8 padding
const STICKY_HEADER_TOP = EDGE_GAP;                  // where the headers rest at the default viewport

function ColumnHeaderOverlay({ headers }: { headers: ColumnLabelData[] }) {
  const { x: vpX, y: vpY, zoom } = useViewport();
  const restingTop = vpY + COL_LABEL_Y * zoom;
  const top        = Math.max(restingTop, STICKY_HEADER_TOP);
  const stuck      = restingTop < STICKY_HEADER_TOP - 0.5;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 4 }}>
      {stuck && (
        <div style={{
          position: 'absolute', left: 0, right: 0, top: 0,
          height:   top + HEADER_HEIGHT * zoom,
          background: 'var(--surface-workspace)',
        }} />
      )}
      {headers.map(data => (
        <div key={data.columnId ?? `${data.variant ?? 'tier'}-${data.level}`} style={{
          position: 'absolute', top,
          left:            vpX + (data.x ?? data.level * COL_WIDTH) * zoom,
          transform:       `scale(${zoom})`,
          transformOrigin: 'top left',
          pointerEvents:   'all',
        }}>
          <ColumnLabelContent data={data} />
        </div>
      ))}
    </div>
  );
}

// ── ColumnSeparatorOverlay — resize columns, and add one ─────────────────────
//
// VAR-162. One separator follows each column, as in Figma's workspace layout
// (`columnSeparator`, node 563:9687). The whole rule is draggable, replacing
// GripHandle's 56px tab that only appeared on hover.
//
// Every gutter can now add a column, not just the one after the last —
// including a leading gutter before column 0, so a new tier can land before
// Primitives, between any two tiers, or after Components. Insertion re-levels
// existing tokens through tier overrides (`handleColumnAction`'s `insertLeft`/
// `insertRight`), the same mechanism move/merge already use — no file write.

function ColumnSeparatorOverlay({
  boxes,
  onResize,
  onInsertColumn,
}: {
  boxes:          ColumnBox[];
  onResize:       (id: string, deltaCanvas: number) => void;
  onInsertColumn: (id: string, action: 'insertLeft' | 'insertRight') => void;
}) {
  const { x: vpX, zoom } = useViewport();
  const first = boxes[0];
  const leadingX = vpX + ((first?.x ?? 0) - COL_GUTTER / 2) * zoom;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 4 }}>
      {/* Leading gutter, ahead of the first column — the only way to land a new
          tier before it, since every other gutter already follows a column.
          Not resizable: there is nothing to its left to widen. */}
      {first && (
        <div style={{ position: 'absolute', left: leadingX - 6, top: 0, bottom: 0, width: 12 }}>
          <ColumnSeparator
            onAddColumn={() => onInsertColumn(first.id, 'insertLeft')}
            addLabel="Add a column before"
          />
        </div>
      )}

      {boxes.map(box => {
        // Centre of the gutter that follows this column — and, for the last
        // column, the empty space after it. Every column has one, the converter
        // column included.
        const gutterCenterX = box.x + box.width + COL_GUTTER / 2;
        const screenX       = vpX + gutterCenterX * zoom;

        return (
          <div key={`sep-${box.id}`} style={{ position: 'absolute', left: screenX - 6, top: 0, bottom: 0, width: 12 }}>
            <ColumnSeparator
              onResize={dx => onResize(box.id, dx / zoom)}
              onAddColumn={() => onInsertColumn(box.id, 'insertRight')}
              addLabel="Add a column after"
            />
          </div>
        );
      })}
    </div>
  );
}

// ── Theme scoping ──────────────────────────────────────────────────────────
//
// A JSON-sourced graph carries every themed build at once, because light and
// dark declare the *same* custom properties with different values. Narrowing to
// the active theme here — at the single point the graph arrives — keeps every
// downstream consumer working on a flat one-value-per-name token list, exactly
// as it did before themes existed.

function scopeToTheme(graph: TokenGraph, allThemes = false): TokenGraph {
  // "All" (VAR-202): every theme at once, one card per token name.
  if (allThemes) {
    return !graph.themes || graph.themes.length <= 1 ? graph : { ...graph, tokens: onePerName(graph.tokens, graph.defaultTheme) };
  }
  const active = graph.activeTheme;
  if (!active || !graph.themes || graph.themes.length <= 1) { return graph; }
  return {
    ...graph,
    tokens: graph.tokens.filter(t => t.theme === undefined || t.theme === active),
  };
}

// ── App ────────────────────────────────────────────────────────────────────────

export default function App() {
  const [graph, setGraph]               = useState<TokenGraph>({
    files: [], collections: [], tokens: [],
    tiers: { '0': 'Primitive', '1': 'Semantic', '2': 'Component' },
    tflowCollections: [],
  });
  const [connected, setConnected]       = useState(false);
  /** Themed Style Dictionary builds this project defines (JSON sources only). */
  const [activeTheme, setActiveTheme]   = useState<string | undefined>();
  const [activeFilter, setActiveFilter] = useState<ReadonlySet<CategoryId>>(new Set());
  const [activeFiles, setActiveFiles]   = useState<Set<string>>(new Set());
  // VAR-202: the variants a CSS project is filtered to. A JSON project switches
  // its active theme instead, so this stays empty there.
  const [cssVariants, setCssVariants]   = useState<ReadonlySet<string>>(new Set());
  const variantsTouched = useRef(false);
  // A JSON project shows one theme build at a time; "All" shows every one. The
  // last graph is kept so the choice re-scopes it without waiting for the host.
  const [showAllThemes, setShowAllThemes] = useState(false);
  const showAllThemesRef = useRef(false);
  const lastIncomingRef  = useRef<TokenGraph | null>(null);
  const [searchQuery, setSearchQuery]   = useState('');
  // Tokens just created: whatever the canvas is filtered to, they show and take
  // focus until a filter changes (see utils/newTokenPin.ts).
  const [pinnedTokens, setPinnedTokens] = useState<ReadonlySet<string>>(new Set());
  // Tokens the user pinned by hand: the same exemption, kept until they unpin it
  // and remembered in the sidecar.
  const [manualPins, setManualPins] = useState<ReadonlySet<string>>(new Set());
  const manualPinsTouched = useRef(false);
  const exemptTokens = useMemo(
    () => (manualPins.size === 0 ? pinnedTokens : new Set([...pinnedTokens, ...manualPins])),
    [pinnedTokens, manualPins],
  );
  const pinnedRef = useRef<ReadonlySet<string>>(exemptTokens);
  pinnedRef.current = exemptTokens;
  // Committed search keywords (chips). A token matches if it satisfies ANY
  // chip (inclusive OR) — typing a comma commits the text before it as a chip.
  const [searchChips, setSearchChips]   = useState<string[]>([]);
  const [themeMode, setThemeMode]        = useState<'light' | 'dark' | 'system'>('system');
  const [sysDark,   setSysDark]          = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  // ── Columns (VAR-194) ────────────────────────────────────────────────────────
  //
  // A column is a record — an id that never changes, a fractional position, and
  // the view state that used to be filed under its level number: title, width,
  // sort criterion, target folder. Moving or merging a column therefore
  // re-files nothing; it changes positions, or removes a record.
  //
  // `storedColumns` is what the user has made of the canvas. `columns` is that
  // plus whatever the data needs (a tier for every level a token is on, a column
  // for the converter nodes when there are converters), derived afresh, so an
  // untouched canvas needs nothing stored and has the same ids every session.
  const [storedColumns, setStoredColumns] = useState<ColumnRecord[]>([]);

  const dataMax = useMemo(() => {
    let max = 0;
    for (const t of graph.tokens)      { if (t.level > max) max = t.level; }
    for (const c of graph.collections) { if (c.level > max) max = c.level; }
    return max;
  }, [graph.tokens, graph.collections]);

  // VAR-166: converters exist as soon as both of their sets do — from the whole
  // graph rather than the filtered one, so filtering never makes columns jump.
  const converterNeeds = useMemo(() => {
    const levelOf = new Map(graph.collections.map(c => [c.id, c.level]));
    const outputs: number[] = [];
    for (const v of graph.converters ?? []) {
      // A generated set is joined to its seed by a plain line, not a node (VAR-33).
      if (v.kind === 'generator') { continue; }
      if (v.sourceId && v.targetId && levelOf.has(v.sourceId) && levelOf.has(v.targetId)) {
        outputs.push(levelOf.get(v.targetId)!);
      } else if (v.status === 'incomplete') {
        // Waiting for sets: it sits before the output's tier, else after the
        // input's, else between the first two tiers.
        outputs.push(v.targetId && levelOf.has(v.targetId) ? levelOf.get(v.targetId)!
          : v.sourceId && levelOf.has(v.sourceId) ? levelOf.get(v.sourceId)! + 1 : 1);
      }
    }
    return outputs.length > 0 ? { beforeTier: Math.min(...outputs), title: CONVERTER_COLUMN_TITLE } : undefined;
  }, [graph.converters, graph.collections]);

  const columns = useMemo(() => reconcileColumns(storedColumns, {
    // A fresh canvas shows at least Primitives / Semantic / Components; once the
    // user has shaped it, a column they merged away stays gone.
    minTiers:   Math.max(dataMax + 1, storedColumns.length > 0 ? 1 : 3),
    tierTitles: LEVEL_LABELS,
    converters: converterNeeds,
  }), [storedColumns, dataMax, converterNeeds]);
  const columnsRef = useRef(columns);
  useEffect(() => { columnsRef.current = columns; }, [columns]);

  /** Whether a change to the columns is the user's, and so is worth keeping. */
  const columnsTouched  = useRef(false);
  const columnsHydrated = useRef(false);

  // Where the FILES list was dragged to in the sidebar (px). Remembered in the
  // sidecar after a short pause so a drag is one write, and only once the user
  // has dragged — an untouched sidebar has nothing to remember.
  const [sidebarFilesHeight, setSidebarFilesHeight] = useState<number | undefined>(undefined);
  const sidebarFilesTouched = useRef(false);
  const handleFilesHeightChange = useCallback((height: number) => {
    sidebarFilesTouched.current = true;
    setSidebarFilesHeight(height);
  }, []);
  useEffect(() => {
    if (!sidebarFilesTouched.current || sidebarFilesHeight === undefined) { return; }
    const timer = setTimeout(() => vscode?.postMessage({ type: 'setSidebarFilesHeight', height: sidebarFilesHeight }), 400);
    return () => clearTimeout(timer);
  }, [sidebarFilesHeight]);
  const commitColumns = useCallback((next: ColumnRecord[]) => {
    columnsTouched.current = true;
    columnsRef.current = next;
    setStoredColumns(next);
  }, []);
  const patchTierAt = useCallback((level: number, patch: Partial<Omit<ColumnRecord, 'id' | 'position' | 'kind'>>) => {
    const tier = tiersOf(columnsRef.current)[level];
    if (tier) { commitColumns(patchColumn(columnsRef.current, tier.id, patch)); }
  }, [commitColumns]);

  // Keep what the user has made of the columns (VAR-194): after a short pause, so
  // dragging a resize handle is one write, and only once they have changed
  // something — an untouched canvas derives the same columns every time and
  // has nothing to remember.
  useEffect(() => {
    if (!columnsTouched.current) { return; }
    const timer = setTimeout(() => vscode?.postMessage({ type: 'setColumns', columns: storedColumns }), 400);
    return () => clearTimeout(timer);
  }, [storedColumns]);

  /** Remember the order a column was dragged into in Workbench order. Never touches a file. */
  const persistWorkbench = useCallback((level: number, order: string[]) => {
    const tier = tiersOf(columnsRef.current)[level];
    if (tier) { commitColumns(patchColumn(columnsRef.current, tier.id, { workbenchOrder: order })); }
  }, [commitColumns]);

  // VAR-167: the column whose title is open for editing — one that has just been created.
  const [renamingColumn, setRenamingColumn] = useState<string | null>(null);

  /**
   * Rename a column. A title that names a role ("Global", "Aliases", "Components"…)
   * maps the column as that role, so the tokens the inference sends there follow
   * it; any other title leaves the mapping as it was.
   */
  const handleRenameColumn = useCallback((id: string, title: string) => {
    const role = roleOfTitle(title);
    commitColumns(patchColumn(columnsRef.current, id, { title, ...(role ? { role } : {}) }));
  }, [commitColumns]);

  /** "Map as…": the column receives the tokens the inference puts in this role (VAR-167). */
  const handleMapAs = useCallback((id: string, role: ColumnRole) => {
    commitColumns(patchColumn(columnsRef.current, id, { role }));
  }, [commitColumns]);

  // The tier columns, by level — what everything below reads.
  const tiers    = useMemo(() => tiersOf(columns), [columns]);
  const maxLevel = tiers.length - 1;

  // Mapping a column as a role, or giving it a title that names one, moves the
  // tokens the inference sent to that role (VAR-167). Keyed on the placement,
  // not on the columns: resizing one must not re-place anything.
  const placement = placementKey(columns);
  useEffect(() => {
    setGraph(g => placeLevels(g, columnsRef.current));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placement]);

  // VAR-127: sort criteria are per column. Alphanumeric and Category are
  // findability tools; Explicit mirrors the files, so one column can be a
  // coding view while another stays a lookup view. Columns without one use
  // DEFAULT_SORT_MODE.
  const sortModes = useMemo(
    () => new Map<number, SortMode>(tiers.flatMap((c, i) => (c.sortMode ? [[i, c.sortMode] as [number, SortMode]] : []))),
    [tiers],
  );
  const sortModeOf = useCallback(
    (level: number): SortMode => sortModes.get(level) ?? DEFAULT_SORT_MODE,
    [sortModes],
  );
  const setSortModeFor = useCallback((level: number, mode: SortMode) => patchTierAt(level, { sortMode: mode }), [patchTierAt]);

  // VAR-81: columnTargetPath — which folder each column's tokens currently come
  // from, shown as a dropdown under the column title. Picking a folder still
  // doesn't move any existing token (VAR-74's job), but VAR-126 does read it
  // as the folder new tokens for that column are created into — see every
  // 'createSingleToken' postMessage below.
  const columnTargetPaths = useMemo(
    () => new Map<number, string>(tiers.flatMap((c, i) => (c.targetPath ? [[i, c.targetPath] as [number, string]] : []))),
    [tiers],
  );
  const setTargetPathFor = useCallback((level: number, path: string) => patchTierAt(level, { targetPath: path }), [patchTierAt]);

  /** Title of every tier column, by level. */
  const columnTitles = useMemo(() => tiers.map((c, i) => c.title ?? `Level ${i}`), [tiers]);
  const [hideNonActiveFile, setHideNonActiveFile] = useState(false);
  // Highlight-dependencies mode (sidebar Workflow toggle): ghost everything
  // outside the tree connected to the current file / canvas selection.
  const [highlightDeps, setHighlightDeps] = useState(false);
  // "Hide ghosts": drop the dimmed out-of-chain nodes instead of leaving them
  // faint. It refines the chain highlight, so it can never be on without it.
  const [hideGhosts, setHideGhosts] = useState(false);
  // VAR-172: draw the @import chains between file groups, and whether there are any to draw.
  const [showImportChains, setShowImportChains] = useState(false);
  const [importChainsAvailable, setImportChainsAvailable] = useState(false);
  // A token's light and dark values as one card with two members, or a card each (Preferences).
  const [groupModes, setGroupModes] = useState(readGroupModes);
  useEffect(() => {
    try { localStorage.setItem(GROUP_MODES_KEY, String(groupModes)); } catch { /* no storage */ }
  }, [groupModes]);
  // VAR-131: `i` drives both chain filters as one control, cycling
  // off → highlight → highlight + hide ghosts → highlight → off. Two of those
  // steps carry the same flags, so the position in the loop is tracked here;
  // clicking either toolbar button resyncs it (see utils/chainFilter.ts).
  const { toasts, show: showToast, dismiss: dismissToast } = useToast();
  const chainStepRef = useRef(0);
  // Pin or unpin by hand (context menu). Remembered in the sidecar once used.
  const handleTogglePins = useCallback((names: string[]) => {
    manualPinsTouched.current = true;
    const already   = manualPinsRef.current;
    const unpinning = names.length > 0 && names.every(n => already.has(n));
    // Workbench order puts pinned cards at the top. A column with an arrangement saved has to be
    // told, or the card would stay where it was put; an unpinned card keeps its place.
    if (!unpinning) {
      const byLevel = new Map<number, Set<string>>();
      for (const n of names.filter(n => !already.has(n))) {
        const g = graphRef.current;
        const level = g.tokens.find(t => t.name === n)?.level ?? g.collections.find(c => c.id === n)?.level;
        if (level !== undefined) { (byLevel.get(level) ?? byLevel.set(level, new Set()).get(level)!).add(n); }
      }
      let cols = columnsRef.current;
      for (const [level, ids] of byLevel) {
        const tier = tiersOf(cols)[level];
        // A column in Workbench order with nothing saved yet is laid out afresh each time, so its
        // order as it stands is saved here: the pins then keep the order they were made in.
        const base = tier?.workbenchOrder?.length ? tier.workbenchOrder
          : sortModeRef.current.get(level) === 'workbench' ? columnOrderRef.current.get(level) : undefined;
        if (tier && base?.length) { cols = patchColumn(cols, tier.id, { workbenchOrder: pinToTop(base, ids, already) }); }
      }
      if (cols !== columnsRef.current) { commitColumns(cols); }
    }
    setManualPins(prev => togglePins(prev, names));
    showToast({ severity: 'info', message: unpinning ? pinToast.unpinned(names.length) : pinToast.pinned(names.length), duration: 3000 });
  }, [showToast, commitColumns]);
  const manualPinsRef = useRef(manualPins);
  manualPinsRef.current = manualPins;
  /** Take every pin off. One undo entry holds the names, so Undo/Redo put them back or clear them again. */
  const handleClearPins = useCallback(() => {
    const names = [...manualPinsRef.current];
    if (names.length === 0) { return; }
    manualPinsTouched.current = true;
    setManualPins(new Set());
    setUndoStack(s => [...s, { kind: 'pins', names }]);
    setRedoStack([]);
    showToast({ severity: 'info', message: pinToast.cleared(names.length), duration: 3000 });
  }, [showToast]);
  useEffect(() => {
    if (!manualPinsTouched.current) { return; }
    const timer = setTimeout(() => vscode?.postMessage({ type: 'setPinnedTokens', tokens: [...manualPins] }), 400);
    return () => clearTimeout(timer);
  }, [manualPins]);

  // A new token is exempt from the filters only until the user changes one: from
  // then on they are asking for what they chose, and it follows the filter like any other.
  useEffect(() => {
    setPinnedTokens(p => (p.size > 0 ? new Set() : p));
  }, [activeFilter, searchChips, activeFiles, hideNonActiveFile, cssVariants, showAllThemes, activeTheme, highlightDeps, hideGhosts]);
  // VAR-200: `alt-i` locks the isolation to what it shows now. The tokens it was
  // seeded from are frozen here, so clicking another token no longer re-isolates
  // and the isolated ones can be edited without the view jumping. null = live.
  const [isolationLock, setIsolationLock] = useState<{ tokens: string[]; collections: string[] } | null>(null);

  const handleHighlightDepsChange = useCallback((on: boolean) => {
    setHighlightDeps(on);
    if (!on) { setHideGhosts(false); setIsolationLock(null); }
    chainStepRef.current = chainFilterStepOf({ highlightDeps: on, hideGhosts: on && hideGhosts });
  }, [hideGhosts]);

  const handleHideGhostsChange = useCallback((on: boolean) => {
    setHideGhosts(on);
    chainStepRef.current = chainFilterStepOf({ highlightDeps: true, hideGhosts: on });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isChainFilterHotkey(e)) { return; }
      e.preventDefault();
      const step = nextChainFilterStep(chainStepRef.current);
      chainStepRef.current = step;
      const { highlightDeps: highlight, hideGhosts: ghosts } = chainFilterStateAt(step);
      setHighlightDeps(highlight);
      setHideGhosts(ghosts);
      if (!highlight) { setIsolationLock(null); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Whether ⌥ is down, read when a connection is dropped (React Flow's onConnect carries
  // no event). Followed in the capture phase so it is current by the time the drop lands.
  const altHeldRef = useRef(false);
  useEffect(() => {
    const follow = (e: KeyboardEvent | MouseEvent) => { altHeldRef.current = e.altKey; };
    const release = () => { altHeldRef.current = false; };
    const events = ['keydown', 'keyup', 'pointerdown', 'pointermove', 'pointerup', 'mouseup'] as const;
    for (const name of events) { window.addEventListener(name, follow as EventListener, true); }
    window.addEventListener('blur', release);
    return () => {
      for (const name of events) { window.removeEventListener(name, follow as EventListener, true); }
      window.removeEventListener('blur', release);
    };
  }, []);

  // VAR-200: alt-i toggles the isolation lock. It also switches the isolation on
  // when it is off, so one chord goes straight to "isolated and held".
  const selectionRef = useRef({ tokens: [] as string[], collections: [] as string[] });
  const lockedRef    = useRef(false);
  lockedRef.current  = isolationLock !== null;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isChainFilterLockHotkey(e)) { return; }
      e.preventDefault();
      const { tokens, collections } = selectionRef.current;
      if (lockedRef.current) {
        setIsolationLock(null);
        showToast({ severity: 'info', message: isolationToast.unlocked, duration: 2500 });
        return;
      }
      if (tokens.length + collections.length === 0) { return; }   // nothing isolated to hold
      setIsolationLock({ tokens, collections });
      showToast({ severity: 'info', message: isolationToast.locked, duration: 3000 });
      if (chainStepRef.current === 0) {
        chainStepRef.current = 1;
        setHighlightDeps(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showToast]);
  const [expandedCollections, setExpandedCollections] = useState<Set<string>>(new Set());
  // Composite cards (VAR-160) start expanded, so their per-parameter edges
  // show; this holds the ones the user folded.
  const [collapsedComposites, setCollapsedComposites] = useState<Set<string>>(new Set());
  // VAR-128: the file groups folded in an Explicit column, each as `<column id>|<file>`.
  // Remembered like the other fold state. A folded group that holds something the user is
  // looking at opens by itself while they do (see `groupsToOpen`), without leaving this set.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  // How a group shows its file's path: the three-state cycle of VAR-76, from the label itself.
  const [pathDisplay, setPathDisplay] = useState<PathDisplay>('short');
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  // VAR-200: remembered in the sidecar once the user has opened or folded
  // something — an untouched canvas has nothing to remember, and the saved state
  // must not be overwritten by the empty one before the first graph arrives.
  const foldTouched = useRef(false);
  useEffect(() => {
    if (!foldTouched.current) { return; }
    const timer = setTimeout(() => vscode?.postMessage({
      type: 'setFoldState', expanded: [...expandedCollections], collapsed: [...collapsedComposites], groups: [...collapsedGroups],
    }), 400);
    return () => clearTimeout(timer);
  }, [expandedCollections, collapsedComposites, collapsedGroups]);

  // Load external fallback tokens on mount
  useEffect(() => {
    loadFallbackTokenGraph().then(fallbackGraph => {
      setGraph(fallbackGraph);
    });
  }, []);

  // Track OS colour-scheme preference for 'system' mode
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Resolved theme: 'system' defers to OS, otherwise use explicit choice
  const theme = themeMode === 'system' ? (sysDark ? 'dark' : 'light') : themeMode;

  // Modals
  const [preferencesOpen,     setPreferencesOpen]     = useState(false);
  // VAR-31: drag resistance before a sideways drag re-tiers a token.
  const [snapTolerance,    setSnapTolerance]    = useState<number>(readSnapTolerance);
  // Maximum zoom, in percent. Kept like the snap distance: in the webview's own storage.
  const [maxZoom, setMaxZoom] = useState<number>(() => {
    try { return clampMaxZoom(localStorage.getItem(MAX_ZOOM_KEY)); } catch { return clampMaxZoom(undefined); }
  });
  useEffect(() => {
    try { localStorage.setItem(MAX_ZOOM_KEY, String(maxZoom)); } catch { /* no storage */ }
  }, [maxZoom]);
  const snapToleranceRef = useRef(snapTolerance);
  useEffect(() => {
    snapToleranceRef.current = snapTolerance;
    try { localStorage.setItem(XDRAG_SNAP_KEY, String(snapTolerance)); } catch { /* no storage */ }
  }, [snapTolerance]);
  const [rampModalOpen,    setRampModalOpen]    = useState(false);
  /** Set the ramp modal is regenerating; null for the create-from-scratch flow. */
  const [rampTarget,       setRampTarget]       = useState<RegenerateTarget | null>(null);
  // VAR-33: what the modal opens with when the set has a seed or saved settings.
  // `cardId` is the set being regenerated, so what it was made with can be kept.
  const [rampSeed, setRampSeed] = useState<{ cardId: string; token?: string; colour?: string; params?: RampParams } | null>(null);
  const closeRampModal = useCallback(() => { setRampModalOpen(false); setRampTarget(null); setRampSeed(null); }, []);
  /** The colour token the Edit Color modal is open on; null when closed. */
  const [colourEditTarget, setColourEditTarget] = useState<ColourEditTarget | null>(null);
  const [spacingModalOpen, setSpacingModalOpen] = useState(false);
  // VAR-75 FilesManager: the scope in force, the modal, and the picker's result.
  const [fileScope,         setFileScope]         = useState<FileScope>(EMPTY_SCOPE);
  const [filesManagerOpen,  setFilesManagerOpen]  = useState(false);
  const [pickedFiles,       setPickedFiles]       = useState<string[] | null>(null);
  /** Set the spacing modal is regenerating; null for the create-from-scratch flow. */
  const [spacingRegenTarget, setSpacingRegenTarget] = useState<SpacingRegenerateTarget | null>(null);
  // TOK-59: first-run Source of Truth picker — shown only until setup is
  // submitted once. In VS Code the extension answers 'ready' with a
  // 'setupState' message (sidecar-persisted); in the browser dev host we
  // fall back to localStorage.
  const [startupOpen,      setStartupOpen]      = useState(
    () => !isVsCodeHost && !localStorage.getItem(SETUP_LS_KEY),
  );
  // The project's saved source of truth. Null until the first run completes;
  // once set, re-opening the modal shows project setup with this pre-selected.
  const [sourceMode,       setSourceMode]       = useState<SourceOfTruth | null>(
    () => isVsCodeHost ? null : (localStorage.getItem(SETUP_LS_KEY) as SourceOfTruth | null),
  );
  // Stealth mode is the project's, kept by the extension in the sidecar; the dev host has nowhere to keep it.
  const [stealth, setStealth] = useState(false);
  const changeStealth = useCallback((on: boolean) => {
    setStealth(on);
    vscode?.postMessage({ type: 'setStealthMode', on });
  }, []);
  // TOK-6: create-new dropdown anchored at the clicked [+] button.
  const [newTokenMenu,     setNewTokenMenu]     = useState<{ x: number; y: number; level: number } | null>(null);

  // ── Multi-select + context menu state (TOK-23) ──────────────────────────────
  const [selectedNodeIds,  setSelectedNodeIds]  = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number; y: number; tokenName: string; level: number;
    /** Set when the right-clicked node is a token array (collection). */
    arrayId?: string;
    /** Set when the right-clicked node is a converter (VAR-166). */
    converterId?: string;
  } | null>(null);

  // New-token focus: name of a just-created token to pan to and auto-edit,
  // set from the extension's 'focusToken' message and cleared once handled.
  const [pendingFocusToken, setPendingFocusToken] = useState<string | null>(null);
  // Whether that focus also opens the token's name for editing. A token created
  // with its name already entered is panned to but not opened again.
  const [pendingFocusEdit, setPendingFocusEdit] = useState(true);
  // A token being created on the canvas. It is not in any file until both its
  // name and its value have been entered (see handleDraftField).
  const [newTokenDraft, setNewTokenDraft] = useState<NewTokenDraft | null>(null);
  /** The "New CSS function" modal, open for the column it was asked from (VAR-219); what to send with the token. */
  const [cssFunctionFor, setCssFunctionFor] = useState<Record<string, unknown> | null>(null);
  /** The "New Colour Modifier" modal, open for the column it was asked from; what to send with the token, and the colour it starts from. */
  const [colorModifierFor, setColorModifierFor] = useState<{ payload: Record<string, unknown>; source?: string } | null>(null);
  const newTokenDraftRef = useRef<NewTokenDraft | null>(null);
  useEffect(() => { newTokenDraftRef.current = newTokenDraft; }, [newTokenDraft]);
  const rfInstanceRef = useRef<ReactFlowInstance<Node<TokenNodeData>, Edge<EdgeData>> | null>(null);

  // ── Promote-with-backward-chain dialog (TOK-7) ──────────────────────────────
  const [promoteChainFor,  setPromoteChainFor]  = useState<{ tokenName: string; level: number } | null>(null);
  const [newPrimitiveName, setNewPrimitiveName] = useState('');

  // ── Group-as-collection dialog (TOK-2) ──────────────────────────────────────
  const [groupModalOpen,   setGroupModalOpen]   = useState(false);
  const [collectionLabel,  setCollectionLabel]  = useState('');

  // Panel widths (resizable via grip handles)
  const sidebar = useSidebarLayout(192);   // 192: wide enough for the category tree to read in full
  // The category rows, each with how many it holds: the collapsed sidebar shows the count and little else.
  const sidebarCategories = useMemo(() => {
    const counts = categoryCounts(graph);
    return CATEGORIES.map(c => ({ id: c.id, label: c.label, parent: c.parent, disabled: !c.supported, count: counts.get(c.id) ?? 0 }));
  }, [graph.tokens, graph.collections]);
  const [previewWidth,     setPreviewWidth]     = useState<number>(PREVIEW_PANEL_WIDTH.initial);

  // Preview panel state
  const [selectedNodeId,         setSelectedNodeId]         = useState<string | null>(null);
  const [selectedCollectionId,   setSelectedCollectionId]   = useState<string | null>(null);
  const [previewCollapsed,       setPreviewCollapsed]        = useState(false);
  // Collection ids present in the current selection, tracked unconditionally
  // (unlike selectedCollectionId, which is nulled by a mixed selection) — lets
  // "add selected tokens to this collection" detect a mixed selection.
  const [selectedCollectionIds,  setSelectedCollectionIds]  = useState<string[]>([]);

  // Persists user-dragged column order across graph rebuilds (explicit mode only)
  const columnOrderRef = useRef<Map<number, string[]>>(new Map());
  // What a column in Explicit order was last dragged to, by level. Kept apart from
  // the layout above, which every other criterion overwrites with its own sort:
  // switching from Alphanumeric back to Explicit must show the files' order again.
  const explicitOrderRef = useRef<Map<number, string[]>>(new Map());
  // The Explicit order a column had before the last drop, to put back if the extension turns the drop down.
  const previousExplicitRef = useRef<{ level: number; order: string[] | undefined } | null>(null);

  // SPIKE01: sortMode mirror for drag callbacks (write-back only fires in
  // explicit mode). Per column since VAR-127, so a drag consults the mode of
  // the column it landed in, not a global one.
  const sortModeRef = useRef<Map<number, SortMode>>(sortModes);
  useEffect(() => { sortModeRef.current = sortModes; }, [sortModes]);

  // Always-current graph ref — used by handleFieldChange to read current values without stale closure
  const graphRef = useRef<TokenGraph>(graph);
  useEffect(() => { graphRef.current = graph; }, [graph]);

  // Local edit history for undo/redo (webview-managed, independent of VS Code's undo stack)
  const [undoStack,   setUndoStack]   = useState<HistoryEntry[]>([]);
  const [redoStack,   setRedoStack]   = useState<HistoryEntry[]>([]);
  // Token names that have been edited but not yet saved
  const [dirtyTokens, setDirtyTokens] = useState<Set<string>>(new Set());

  // ── Column geometry ─────────────────────────────────────────────────────────
  // Card width per tier level (drag-adjustable) — kept on the column records.
  const columnWidths = useMemo(
    () => Object.fromEntries(tiers.flatMap((c, i) => (c.width ? [[i, c.width]] : []))) as Record<number, number>,
    [tiers],
  );

  const cardWidthOf = useCallback(
    (level: number) => columnWidths[level] ?? CARD_WIDTH_DEFAULT,
    [columnWidths],
  );

  // Where every column sits, tier columns and the converter column alike; x
  // offsets are the prefix sum of widths plus gutters, so widening one column
  // pushes every column after it.
  const layout = useMemo(() => computeColumnLayout(columns, {
    defaultWidth: CARD_WIDTH_DEFAULT, converterWidth: CONVERTER_W, gutter: COL_GUTTER,
  }), [columns]);
  /** x of each tier column by level — what the token cards are placed by. */
  const colX = layout.tierX;

  // Stable refs so []-memoized drag handlers always read current offsets
  const colXRef = useRef(colX);
  useEffect(() => { colXRef.current = colX; }, [colX]);
  const maxLevelRef = useRef(maxLevel);
  useEffect(() => { maxLevelRef.current = maxLevel; }, [maxLevel]);

  const handleColumnResize = useCallback((id: string, deltaCanvas: number) => {
    const col = columnsRef.current.find(c => c.id === id);
    if (!col || col.collapsed) { return; }
    const min     = col.kind === 'converters' ? CONVERTER_W_MIN : CARD_WIDTH_MIN;
    const current = col.width ?? (col.kind === 'converters' ? CONVERTER_W : CARD_WIDTH_DEFAULT);
    const next    = Math.round(Math.min(CARD_WIDTH_MAX, Math.max(min, current + deltaCanvas)));
    if (next !== current) { commitColumns(patchColumn(columnsRef.current, id, { width: next })); }
  }, [commitColumns]);

  /** Fold a column to its strip, or open it again. Kept with the column, so it is there on the next visit. */
  const handleToggleColumn = useCallback((id: string) => {
    const col = columnsRef.current.find(c => c.id === id);
    if (col) { commitColumns(patchColumn(columnsRef.current, id, { collapsed: col.collapsed ? undefined : true })); }
  }, [commitColumns]);

  /** Put the columns and their explicit order back to a snapshot (column change, Undo/Redo). */
  const applyColumnView = useCallback((view: ColumnViewState) => {
    commitColumns(view.columns);
    explicitOrderRef.current = new Map(view.order);
    columnOrderRef.current   = new Map(view.order);
  }, [commitColumns]);

  /**
   * A column-level structural change, on any column. A tier column can move past
   * a neighbour, merge into one (the header's "More" menu), or gain a new empty
   * column on either side (every separator's "+", VAR-162); the converter
   * column can move and gain neighbours too. Tokens change tier through tier
   * overrides only — no token file is touched — and since a column's own view
   * state lives on its record, it travels with the column with nothing to
   * re-file. One undo entry covers both halves.
   */
  const handleColumnAction = useCallback((columnId: string, action: ColumnAction) => {
    const cols   = columnsRef.current;
    const g      = graphRef.current;
    const levels = displayedLevels(g.tokens, g.collections);
    const occupied = new Set(levels.values());
    const plan = planColumnAction(cols, columnId, action, taken => newColumnId(taken), {
      holdsTokens: level => occupied.has(level),
    });
    if (!plan) { return; }
    const { columns: nextCols, tokenStep } = plan;
    // A new column asks for its name straight away (VAR-167).
    if (plan.created) { setRenamingColumn(plan.created.id); }

    const before: ColumnViewState = { columns: cols, order: new Map(explicitOrderRef.current) };

    const planned   = tokenStep ? planLevels(levels, tokenStep.action, tokenStep.level) : new Map<string, number>();
    const overrides = g.tierOverrides ?? {};
    const changes: LevelChange[] = [...planned].map(([tokenName, newLevel]) =>
      ({ tokenName, oldLevel: overrides[tokenName], newLevel }));

    const isMerge = action === 'mergeLeft' || action === 'mergeRight';
    const after: ColumnViewState = {
      columns: nextCols,
      order: tokenStep
        ? remapColumns(before.order, tokenStep.action, tokenStep.level,
            isMerge ? (t, s) => [...(t ?? []), ...(s ?? [])] : undefined)
        : before.order,
    };

    if (changes.length > 0) {
      setGraph(prev => applyLevels(prev, changes));
      postTierLevels(changes, 'newLevel');
    }
    applyColumnView(after);
    const revert = changes.map(c => ({ tokenName: c.tokenName, newLevel: levels.get(c.tokenName) }));
    setUndoStack(s => [...s, { kind: 'column', changes, revert, before, after }]);
    setRedoStack([]);
  }, [applyColumnView]);
  // VAR-81: every folder a level's tokens live in, for the columnTargetPath
  // dropdown. Derived from the raw graph rather than the filtered view, so
  // the option list doesn't shrink under an active filter.
  const targetPathOptionsByLevel = useMemo(() => {
    const byLevel = new Map<number, Set<string>>();
    for (const t of graph.tokens) {
      const folders = byLevel.get(t.level) ?? new Set<string>();
      folders.add(folderPath(t.file));
      byLevel.set(t.level, folders);
    }
    const sorted = new Map<number, string[]>();
    for (const [level, folders] of byLevel) { sorted.set(level, Array.from(folders).sort()); }
    return sorted;
  }, [graph.tokens]);

  /** Levels with something drawn in them — a column without any can simply be deleted. */
  const occupiedLevels = useMemo(() => {
    const out = new Set<number>();
    for (const t of graph.tokens)      { out.add(t.level); }
    for (const c of graph.collections) { out.add(c.level); }
    return out;
  }, [graph.tokens, graph.collections]);

  // Drawn by ColumnHeaderOverlay, not as nodes, so they can stay put while the cards scroll.
  // One per column, tier or converter, left to right.
  const columnHeaders = useMemo((): ColumnLabelData[] => {
    const sorted = sortColumns(columns);
    const boxes  = new Map(layout.boxes.map(b => [b.id, b]));
    return sorted.map((c, i): ColumnLabelData => {
      const box = boxes.get(c.id)!;
      const left  = sorted[i - 1];
      const right = sorted[i + 1];
      const titleOf = (col?: ColumnRecord) => (col ? col.title ?? (col.kind === 'converters' ? CONVERTER_COLUMN_TITLE : undefined) : undefined);
      if (c.kind === 'converters') {
        return {
          label: c.title ?? CONVERTER_COLUMN_TITLE, level: tierRank(columns, c.id), columnId: c.id, theme,
          variant: 'converters', x: box.x, width: box.width,
          neighbours: { left: left ? titleOf(left) ?? 'column' : undefined, right: right ? titleOf(right) ?? 'column' : undefined },
          onColumnAction: (action: ColumnAction) => handleColumnAction(c.id, action),
        };
      }
      const level = tierRank(columns, c.id);
      return {
        label: columnTitles[level], level, columnId: c.id, theme, x: box.x, width: box.width,
        collapsed:        c.collapsed === true,
        onToggleCollapse: () => handleToggleColumn(c.id),
        role:        effectiveRole(c),
        onMapAs:     (role: ColumnRole) => handleMapAs(c.id, role),
        onRename:    (title: string) => handleRenameColumn(c.id, title),
        autoRename:  renamingColumn === c.id,
        onRenameEnd: () => setRenamingColumn(null),
        isEmpty:     !occupiedLevels.has(level),
        canDelete:   maxLevel > 0,
        sortMode:         sortModeOf(level),
        onSortModeChange: (mode: SortMode) => setSortModeFor(level, mode),
        onDoubleClick:    c.collapsed ? undefined : () => selectColumnByLevelRef.current(level),
        targetPathOptions:  targetPathOptionsByLevel.get(level),
        targetPath:         columnTargetPaths.get(level),
        onTargetPathChange: (path: string) => setTargetPathFor(level, path),
        // Moving swaps with whatever column is next door; merging is between tiers only.
        neighbours: { left: left ? titleOf(left) ?? columnTitles[level - 1] : undefined, right: right ? titleOf(right) ?? columnTitles[level + 1] : undefined },
        mergeNeighbours: { left: level > 0 ? columnTitles[level - 1] : undefined, right: level < maxLevel ? columnTitles[level + 1] : undefined },
        onColumnAction: (action: ColumnAction) => handleColumnAction(c.id, action),
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, layout, maxLevel, sortModes, theme, targetPathOptionsByLevel, columnTargetPaths, columnTitles, handleColumnAction, handleToggleColumn,
      handleMapAs, handleRenameColumn, renamingColumn, occupiedLevels]);

  // Extension message handler
  useEffect(() => {
    vscode?.postMessage({ type: 'ready' });
    const handler = (event: MessageEvent) => {
      const msg = event.data;
      if (msg?.type === 'tokenGraph') {
        const incoming: TokenGraph = msg.data;
        // The Variants menu (VAR-202) switches which Style Dictionary build is shown
        // in a JSON project. A CSS project lists its themes and breakpoints there
        // too; its canvas shows everything until a variant is picked.
        setActiveTheme(incoming.activeTheme);
        // The payload carries every theme so switching is instant, but the
        // canvas only ever draws one: a themed override declares the same CSS
        // custom property as its base, and showing both would render each
        // token twice with different values.
        lastIncomingRef.current = incoming;
        if (!columnsHydrated.current && incoming.sourceMode === 'json' && !variantsTouched.current && incoming.activeVariants?.includes('all')) {
          showAllThemesRef.current = true;
          setShowAllThemes(true);
        }
        const scoped = scopeToTheme(incoming, showAllThemesRef.current);
        const incomingScope = incoming.fileScope ?? EMPTY_SCOPE;
        setFileScope(incomingScope);
        // A graph with no tokens is normally a failed read and is ignored; under
        // a file scope it is legitimate — the user excluded everything.
        if (scoped.tokens.length > 0 || hasScope(incomingScope)) {
          // The first graph carries the columns the user shaped in an earlier
          // session. Only the first: after that the canvas is the source of truth.
          let cols = columnsRef.current;
          if (!columnsHydrated.current) {
            columnsHydrated.current = true;
            if (incoming.columns && incoming.columns.length > 0) { setStoredColumns(incoming.columns); cols = incoming.columns; }
            if (incoming.sidebarFilesHeight !== undefined && !sidebarFilesTouched.current) { setSidebarFilesHeight(incoming.sidebarFilesHeight); }
            if (incoming.pinnedTokens?.length && !manualPinsTouched.current) { setManualPins(new Set(incoming.pinnedTokens)); }
            if (incoming.activeVariants?.length && !variantsTouched.current) { setCssVariants(new Set(incoming.activeVariants)); }
            if (!foldTouched.current) {
              if (incoming.expandedCollections?.length) { setExpandedCollections(new Set(incoming.expandedCollections)); }
              if (incoming.collapsedComposites?.length) { setCollapsedComposites(new Set(incoming.collapsedComposites)); }
              if (incoming.collapsedFileGroups?.length) { setCollapsedGroups(new Set(incoming.collapsedFileGroups)); }
            }
          }
          // Each inferred tier goes to the column mapped as its role (VAR-167).
          setGraph(placeLevels(scoped, cols));
          setConnected(true);
          setActiveFiles(new Set());
        }
      } else if (msg?.type === 'moveRejected') {
        // The extension did not write the drop (VAR-170): the column goes back to the order the files give.
        const prev = previousExplicitRef.current;
        if (prev) {
          if (prev.order) { explicitOrderRef.current.set(prev.level, prev.order); } else { explicitOrderRef.current.delete(prev.level); }
          previousExplicitRef.current = null;
        }
      } else if (msg?.type === 'toast') {
        showToast({ severity: msg.severity, message: msg.message, duration: msg.duration });
      } else if (msg?.type === 'setupState') {
        // First run only: no persisted source mode → show the setup modal.
        // Otherwise adopt the saved mode so the header button re-opens the
        // same dialog as project setup, pre-filled.
        setSourceMode((msg.sourceMode as SourceOfTruth | null) ?? null);
        setStealth(msg.stealth === true);
        if (!msg.sourceMode) { setStartupOpen(true); }
      } else if (msg?.type === 'filesPicked') {
        setPickedFiles(msg.files as string[]);
      } else if (msg?.type === 'focusToken') {
        // A single token was just created — pan to it and auto-edit its name
        // (see the pan effect below) instead of announcing it via toast.
        setPendingFocusEdit(msg.edit !== false);
        setPendingFocusToken(msg.tokenName as string);
        setPinnedTokens(prev => pinToken(prev, msg.tokenName as string));
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // ── Variants (VAR-202) ────────────────────────────────────────────────────
  // Schemes, brands and breakpoints the project defines. A JSON project's are its
  // themed builds, and only worth a menu when there is more than one.
  const isJsonSource = graph.sourceMode === 'json';
  const variants = useMemo(() => {
    if (isJsonSource && (graph.themeInfo?.length ?? 0) < 2) { return []; }
    const decls = function* () {
      const all = [...graph.tokens, ...graph.collections.flatMap(c => c.tokens)];
      for (const t of all) { yield t; for (const d of t.otherDecls ?? []) { yield d; } }
    };
    return buildVariants({ themeInfo: graph.themeInfo, defaultTheme: graph.defaultTheme, decls: decls() });
  }, [isJsonSource, graph.themeInfo, graph.defaultTheme, graph.tokens, graph.collections]);

  // What the sidebar shows as selected, and what the canvas is filtered to.
  const variantFilter = useMemo(
    () => (isJsonSource ? new Set<string>() : pruneSelection(cssVariants, variants)),
    [isJsonSource, cssVariants, variants],
  );
  const activeVariantIds = useMemo(
    () => (isJsonSource
      ? new Set(showAllThemes ? [] : [themeVariantId(activeTheme ?? graph.defaultTheme ?? '')])
      : variantFilter),
    [isJsonSource, showAllThemes, activeTheme, graph.defaultTheme, variantFilter],
  );

  // The tokens and sets as the selected variants declare them. Nothing selected
  // is the graph itself, so a project that never uses the menu is untouched.
  // With none picked on an axis every variant on it shows at once, so each token also
  // carries the cards for its other variants (see withVariantRows).
  const viewTokens      = useMemo(
    () => {
      const shown = withPinned(projectTokens(graph.tokens, variantFilter, graph.defaultTheme, graph.collections), graph.tokens, exemptTokens);
      // Grouped, a token's variants are members of its card and the Variants filter disables
      // the ones it leaves out instead of taking them away (utils/modeSets.ts); with grouping
      // off they are drawn a card each.
      return withVariantRows(
        groupModes ? withModeSets(shown, variants, variantFilter, graph.defaultTheme) : shown,
        variantFilter, graph.defaultTheme,
      );
    },
    [graph.tokens, graph.collections, variantFilter, graph.defaultTheme, exemptTokens, groupModes, variants],
  );

  const viewCollections = useMemo(() => projectCollections(graph.collections, variantFilter, graph.defaultTheme), [graph.collections, variantFilter, graph.defaultTheme]);

  // Which declaration each visible token stands for, so an edit made under a
  // variant is written to that declaration and not to the token's base one.
  const viewScopesRef = useRef<Map<string, string> | null>(null);
  viewScopesRef.current = useMemo(() => {
    if (variantFilter.size === 0) { return null; }
    const scopes = new Map<string, string>();
    for (const t of [...viewTokens, ...viewCollections.flatMap(c => c.tokens)]) {
      if (t.selector !== undefined && !scopes.has(t.name)) { scopes.set(t.name, t.selector); }
    }
    return scopes;
  }, [variantFilter, viewTokens, viewCollections]);

  const handleVariantClick = useCallback((id: string) => {
    if (isJsonSource) {
      if (!id.startsWith('theme:')) { return; }
      const theme = id.slice('theme:'.length);
      // Optimistic: switch the canvas now, and let the extension persist it and echo the graph.
      if (showAllThemesRef.current) {
        showAllThemesRef.current = false;
        setShowAllThemes(false);
        vscode?.postMessage({ type: 'setActiveVariants', variants: [] });
      }
      setActiveTheme(theme);
      vscode?.postMessage({ type: 'setTheme', theme });
      return;
    }
    variantsTouched.current = true;
    setCssVariants(prev => nextVariantSelection(prev, id, variants));
  }, [isJsonSource, variants]);

  /** "All": no variant filter, so every scheme shows at once — a converter needs both its sets on the canvas. */
  const handleVariantAllClick = useCallback(() => {
    variantsTouched.current = true;
    if (isJsonSource) {
      // Edits are written to the host's active theme, so make that the default
      // one: it is the declaration each card shows.
      const base = lastIncomingRef.current?.defaultTheme;
      showAllThemesRef.current = true;
      setShowAllThemes(true);
      if (base) { setActiveTheme(base); vscode?.postMessage({ type: 'setTheme', theme: base }); }
      vscode?.postMessage({ type: 'setActiveVariants', variants: ['all'] });
      const last = lastIncomingRef.current;
      if (last) { setGraph(placeLevels(scopeToTheme(last, true), columnsRef.current)); }
      return;
    }
    setCssVariants(new Set());
  }, [isJsonSource]);

  /** Clicking an axis's parent row lifts the filter on it. */
  const handleVariantAxisClick = useCallback((axis: 'scheme' | 'brand' | 'media') => {
    variantsTouched.current = true;
    const onAxis = new Set(variants.filter(v => v.axis === axis).map(v => v.id));
    setCssVariants(prev => new Set([...prev].filter(id => !onAxis.has(id))));
  }, [variants]);

  // Remembered in the sidecar once the user has picked something.
  useEffect(() => {
    if (!variantsTouched.current) { return; }
    const timer = setTimeout(() => vscode?.postMessage({ type: 'setActiveVariants', variants: [...cssVariants] }), 400);
    return () => clearTimeout(timer);
  }, [cssVariants]);

  // Stable token lookup map — includes collection members so resolveColor works for scale tokens,
  // and the tokens a picked variant leaves out, which still resolve to their base value.
  const tokenMap = useMemo(
    () => buildTokenLookup({ tokens: viewTokens, collections: viewCollections }, graph),
    [viewTokens, viewCollections, graph],
  );

  // ── Live generators (VAR-33) ──────────────────────────────────────────────
  // A set generated from a seed token follows it: when the seed resolves to another colour
  // than the one the set was last made from, it is generated again with the settings it was
  // made with (utils/liveGenerators.ts). The seed is read where the set is declared, in the set's
  // own theme, not as the Variants filter shows it, so a set is never regenerated from another
  // theme's value.
  // Each attempt is remembered by generator, last colour and new colour, so a write the host
  // refuses is not retried in a loop, and a seed changed back is still a change.
  const liveAttemptsRef = useRef(new Set<string>());
  useEffect(() => {
    if (!vscode || !graph.converters?.length) { return; }
    for (const w of liveGeneratorWork(graph.converters, graph)) {
      const conv = graph.converters.find(c => c.id === w.id);
      const key = `${w.id}:${conv?.seedSync ?? ''}:${w.seedHex}`;
      if (liveAttemptsRef.current.has(key)) { continue; }
      liveAttemptsRef.current.add(key);
      if (w.kind === 'baseline') { vscode.postMessage({ type: 'markGeneratorSeed', id: w.id, seedSync: w.seedHex }); continue; }
      postRegenerate(w.card.prefix, w.ramp, { target: refOfCard(w.card), seed: w.seed, params: w.params, seedSync: w.seedHex }, true);
      showToast({ severity: 'info', message: rampToast.followedSeed(w.card.label, w.seed.replace(/^--/, '')), duration: 4000 });
    }
  }, [graph, showToast]);

  // What value fields can complete to (VAR-159): keywords plus tokens, per field kind.
  const suggestionIndex = useMemo(() => buildSuggestionIndex([...tokenMap.values()]), [tokenMap]);
  /** The colour a typed CSS value stands for: a literal, a var() followed through the tokens, or a modifier worked out. */
  const resolveColourValue = useCallback((value: string): string | undefined => {
    const refs = [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);
    return resolveEntryColor({ name: '', rawValue: value, refs, file: '', level: 0 } as TokenEntry, tokenMap) ?? (refs.length ? undefined : value);
  }, [tokenMap]);
  /** The colour a colour modifier's card starts from: its `from` row, bound or typed. */
  const modifierSource = useCallback((parts: readonly CompositePart[]): string | undefined => {
    const from = parts.find(p => p.role === 'from');
    return from ? resolveColourValue(from.ref ? `var(${from.ref})` : from.value ?? '') : undefined;
  }, [resolveColourValue]);
  /** What a new colour modifier starts from when it wasn't dragged from a colour: the project's first colour token. */
  const firstColourSource = useMemo(() => {
    const first = [...tokenMap.values()].find(t => resolveEntryColor(t, tokenMap));
    return first ? `var(${first.name})` : undefined;
  }, [tokenMap]);

  // ── Search terms: committed chips, combined with OR ───────────────────────
  // VAR-200: the text being typed does not filter until a comma, Enter or
  // leaving the field commits it as a chip.
  const searchTerms = useMemo(() => termsOf(searchChips), [searchChips]);

  /** Comma commits the text before it as chips; the remainder stays live. */
  // The rules are `utils/tokenSearch.ts`, shared with the Figma plugin.
  const handleSearchChange = useCallback((q: string) => {
    setSearchQuery(commitChips([], q).text);
    if (q.includes(',')) { setSearchChips(prev => commitChips(prev, q).chips); }
  }, []);

  const handleClearChips = useCallback(() => setSearchChips([]), []);

  const handleRemoveChip = useCallback((chip: string) => {
    setSearchChips(prev => removeChip(prev, chip));
  }, []);

  /** Backspace on an empty input pops the last chip back out. */
  const handlePopChip = useCallback(() => {
    setSearchChips(prev => popChip(prev));
  }, []);

  // Filtered token list — when hideNonActiveFile is true and files are selected, tokens from
  // other files are removed from the canvas entirely; otherwise activeFiles dims nodes via styles.
  const filteredTokens = useMemo(() => {
    let ts = viewTokens;
    if (activeFilter.size > 0) ts = ts.filter(t => inAnyCategory(categoryOfToken(t), activeFilter));
    if (searchTerms.length > 0) {
      ts = ts.filter(t => tokenMatches(t, searchTerms));
    }
    if (activeFiles.size > 0 && hideNonActiveFile) ts = ts.filter(t => activeFiles.has(t.file));
    // A token just created shows whatever the filters say.
    return withPinned(ts, viewTokens, exemptTokens);
  }, [viewTokens, activeFilter, searchTerms, activeFiles, hideNonActiveFile, exemptTokens]);

  // Collections filtered by the same rules as tokens (activeFiles handled via dimming, not removal)
  const filteredCollections = useMemo(() => {
    let cs = viewCollections;
    if (activeFilter.size > 0) cs = cs.filter(c => inAnyCategory(categoryOfSet(c), activeFilter));
    if (searchTerms.length > 0) {
      cs = cs.filter(c => setMatches(c, searchTerms));
    }
    if (activeFiles.size > 0 && hideNonActiveFile) cs = cs.filter(c => activeFiles.has(c.file));
    // A set pinned by hand shows whatever the filters say, as a pinned token does.
    return withPinnedSets(cs, viewCollections, exemptTokens);
  }, [viewCollections, activeFilter, searchTerms, activeFiles, hideNonActiveFile, exemptTokens]);

  // Token names that belong to a visible collection — excluded from individual nodes
  const collectionMemberNames = useMemo(
    () => new Set(filteredCollections.flatMap(c => c.tokens.map(t => t.name))),
    [filteredCollections],
  );

  // Individual tokens: collection members are represented by the collection node
  const filteredIndividualTokens = useMemo(
    () => filteredTokens.filter(t => !collectionMemberNames.has(t.name)),
    [filteredTokens, collectionMemberNames],
  );

  // Files that contain at least one token (individual or collection member) — used by
  // the sidebar "Hide files that have no tokens" filter (TOK-39). Recomputed when the graph changes.
  const filesWithTokens = useMemo(() => {
    const s = new Set<string>();
    for (const t of graph.tokens)      s.add(t.file);
    for (const c of graph.collections) for (const m of c.tokens) s.add(m.file);
    return s;
  }, [graph.tokens, graph.collections]);

  // Maps each collection-member token name → its collection's id (for edge routing)
  const tokenToCollectionId = useMemo(() => {
    const map = new Map<string, string>();
    // VAR-168: a token name now appears on every scope's card, so the base
    // card claims the mapping and themed cards are skipped. A `var()` chain
    // resolves against the base declaration, so that is where its edges
    // belong; routing them to whichever card happened to be built last would
    // point references at a theme the author never referenced.
    for (const c of filteredCollections) {
      if (c.theme) { continue; }
      for (const t of c.tokens) { map.set(t.name, c.id); }
    }
    for (const c of filteredCollections) {
      if (!c.theme) { continue; }
      for (const t of c.tokens) { if (!map.has(t.name)) { map.set(t.name, c.id); } }
    }
    return map;
  }, [filteredCollections]);

  // Fast lookup: collectionId → CollectionEntry (used by layout helpers)
  const collectionMap = useMemo(
    () => new Map(filteredCollections.map(c => [c.id, c])),
    [filteredCollections],
  );

  // VAR-166: the converters that can be drawn — both of their sets are on the
  // canvas. They all go in the converter column.
  const converterBox = useMemo(() => layout.boxes.find(b => b.kind === 'converters'), [layout]);
  const drawnConverters = useMemo((): DrawnConverter[] => {
    const out: DrawnConverter[] = [];
    if (!converterBox) { return out; }
    for (const v of graph.converters ?? []) {
      if (v.kind === 'generator') { continue; }
      // One waiting for sets is drawn with whatever ends it has; a finished one
      // needs both of its sets on the canvas.
      if (v.status === 'incomplete') {
        out.push({
          id: v.id,
          ...(v.sourceId && collectionMap.has(v.sourceId) ? { sourceId: v.sourceId } : {}),
          ...(v.targetId && collectionMap.has(v.targetId) ? { targetId: v.targetId } : {}),
        });
        continue;
      }
      if (!v.sourceId || !v.targetId) { continue; }
      if (!collectionMap.has(v.sourceId) || !collectionMap.has(v.targetId)) { continue; }
      out.push({ id: v.id, sourceId: v.sourceId, targetId: v.targetId, ...(v.loop ? { loop: true } : {}) });
    }
    return out;
  }, [graph.converters, collectionMap, converterBox]);

  // VAR-33: a set generated from a seed token is joined to it by one line. The
  // seed is a token drawn on its own card, or inside a set's.
  const drawnGenerators = useMemo((): DrawnGenerator[] => {
    const out: DrawnGenerator[] = [];
    for (const v of graph.converters ?? []) {
      if (v.kind !== 'generator' || !v.seed || !v.targetId || !collectionMap.has(v.targetId)) { continue; }
      // The host marks one whose seed reads what it generates (converterLoops.ts).
      const flag = v.loop ? { loop: true } : {};
      if (filteredIndividualTokens.some(t => t.name === v.seed)) { out.push({ id: v.id, seedId: v.seed, targetId: v.targetId, ...flag }); continue; }
      const card = tokenToCollectionId.get(v.seed);
      if (card && collectionMap.has(card)) { out.push({ id: v.id, seedId: card, seedHandle: v.seed, targetId: v.targetId, ...flag }); }
    }
    return out;
  }, [graph.converters, collectionMap, filteredIndividualTokens, tokenToCollectionId]);

  // Stable refs so drag callbacks (memoized with []) can always read current values
  const collectionMapRef       = useRef(collectionMap);
  const expandedCollectionsRef = useRef(expandedCollections);
  const collapsedCompositesRef = useRef(collapsedComposites);
  const tokenMapRef            = useRef(tokenMap);
  useEffect(() => { collectionMapRef.current       = collectionMap;       }, [collectionMap]);
  useEffect(() => { expandedCollectionsRef.current = expandedCollections; }, [expandedCollections]);
  useEffect(() => { collapsedCompositesRef.current = collapsedComposites; }, [collapsedComposites]);
  useEffect(() => { tokenMapRef.current             = tokenMap;           }, [tokenMap]);

  // ── Highlight-dependencies ghosting (sidebar Workflow toggle) ──────────────
  //
  // ghostIds  → nodes rendered with the existing "ghost" dim style (opacity
  //             0.25, no pointer events — same as the activeFile dim).
  // hiddenIds → nodes removed from view entirely (React Flow `hidden`).
  //
  // File selected  → seed = every token on the active file; foreign tokens
  //                  connected to that tree ghost, unconnected ones hide.
  // No file        → seed = the canvas selection (tokens + array members);
  //                  everything outside the selection's tree ghosts, so the
  //                  selected token's dependency tree stays highlighted.
  const liveGhosts = useMemo(() => {
    if (!highlightDeps) return EMPTY_GHOSTS;

    // Token-level adjacency over var() refs (undirected), covering individual
    // tokens and array members alike.
    const allTokens = [...viewTokens, ...viewCollections.flatMap(c => c.tokens)];
    const adj = new Map<string, string[]>();
    const link = (a: string, b: string) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a)!.push(b);
      adj.get(b)!.push(a);
    };
    for (const t of allTokens) for (const ref of t.refs) link(t.name, ref);

    const seeds: string[] = [];
    if (activeFiles.size > 0) {
      for (const t of allTokens) if (activeFiles.has(t.file)) seeds.push(t.name);
    } else {
      // VAR-200: a locked isolation keeps its frozen seeds, not the live selection.
      const seedTokens      = isolationLock?.tokens      ?? selectedNodeIds;
      const seedCollections = isolationLock?.collections ?? selectedCollectionIds;
      seeds.push(...seedTokens);
      for (const cid of seedCollections) {
        const c = collectionMap.get(cid);
        if (c) seeds.push(...c.tokens.map(t => t.name));
      }
    }
    if (seeds.length === 0) return EMPTY_GHOSTS;

    // Transitive closure — the "tree" reachable from the seeds.
    const connected = new Set(seeds);
    const queue = [...seeds];
    while (queue.length > 0) {
      const cur = queue.pop()!;
      for (const next of adj.get(cur) ?? []) {
        if (!connected.has(next)) { connected.add(next); queue.push(next); }
      }
    }

    // A collection node is connected when any of its members is.
    const nodeConnected = (id: string): boolean => {
      const coll = collectionMap.get(id);
      if (coll) return coll.tokens.some(t => connected.has(t.name));
      return connected.has(id);
    };

    const ghostIds  = new Set<string>();
    const hiddenIds = new Set<string>();
    const classify = (id: string, file: string) => {
      if (exemptTokens.has(id)) return;                          // pinned: never a ghost
      if (activeFiles.size > 0) {
        if (activeFiles.has(file)) return;                       // own file: full opacity
        (nodeConnected(id) ? ghostIds : hiddenIds).add(id);    // foreign: ghost or hide
      } else if (!nodeConnected(id)) {
        ghostIds.add(id);                                      // outside the selected tree
      }
    };
    for (const t of filteredIndividualTokens) classify(t.name, t.file);
    for (const c of filteredCollections)      classify(c.id, c.file);

    const ghosting = { ghostIds, hiddenIds };
    return hideGhosts ? withGhostsHidden(ghosting) : ghosting;
  }, [highlightDeps, hideGhosts, activeFiles, exemptTokens, selectedNodeIds, selectedCollectionIds, isolationLock,
      viewTokens, viewCollections, collectionMap,
      filteredIndividualTokens, filteredCollections]);

  // A collapsed column draws no cards: they drop out of the layout like hidden ghosts do, and the lines to
  // them go with them (React Flow draws none to a hidden node). Nothing about the cards themselves changes.
  const foldedLevels = useMemo(() => new Set(tiers.flatMap((c, i) => (c.collapsed ? [i] : []))), [tiers]);
  const foldedLevelsRef = useRef(foldedLevels);
  foldedLevelsRef.current = foldedLevels;
  const ghosts = useMemo(() => {
    if (foldedLevels.size === 0) { return liveGhosts; }
    const folded = new Set<string>();
    for (const t of viewTokens)      { if (foldedLevels.has(t.level)) { folded.add(t.name); } }
    for (const c of viewCollections) { if (foldedLevels.has(c.level)) { folded.add(c.id); } }
    return { ...liveGhosts, hiddenIds: new Set([...(liveGhosts.hiddenIds ?? []), ...folded]) };
  }, [liveGhosts, foldedLevels, viewTokens, viewCollections]);

  // Ref lets the node-build effect apply current ghosting without re-running
  // (and rebuilding edges) on every selection change. The re-style effect
  // itself lives below useNodesState (it needs setNodes).
  const ghostsRef = useRef(ghosts);
  // Ghosts only take clicks while the isolation follows the selection.
  const ghostsClickableRef = useRef(true);
  ghostsClickableRef.current = activeFiles.size === 0 && !isolationLock;
  useEffect(() => {
    selectionRef.current = { tokens: selectedNodeIds, collections: selectedCollectionIds };
  }, [selectedNodeIds, selectedCollectionIds]);

  // Selection model refs (TOK-38/54/55)
  const selectionAnchorRef  = useRef<string | null>(null);  // last plain-clicked node
  const modifierActiveRef   = useRef(false);                // Ctrl/Cmd/Shift held
  // Shift tracked separately: while held, the range anchor must NOT move —
  // ReactFlow fires onSelectionChange for the shift-click itself before our
  // onNodeClick computes the range, which used to clobber the anchor.
  const shiftHeldRef        = useRef(false);
  // selectColumnByLevel is assigned after setNodes is available (ref pattern avoids ordering deps)
  const selectColumnByLevelRef = useRef<(level: number) => void>(() => {});

  // ── File groups (VAR-127, VAR-128) ─────────────────────────────────────────
  // An Explicit column is drawn as the files it is made of: a panel and a label row
  // around each file's cards, folded into one card when the user folds it. Everything
  // below reads the fold state from refs, so drag handlers and layout passes always see
  // what is on screen.
  const collapsedGroupsRef = useRef(collapsedGroups);
  collapsedGroupsRef.current = collapsedGroups;
  const autoOpenRef  = useRef<ReadonlySet<string>>(new Set());
  const groupBlocksRef = useRef<Map<number, GroupBlock[]>>(new Map());
  /** Card id → the node id of its group, for hover: a card lights up the group it is in. */
  const cardGroupRef = useRef<Map<string, string>>(new Map());
  const pathDisplayRef = useRef(pathDisplay);
  pathDisplayRef.current = pathDisplay;
  const hoveredGroupRef = useRef(hoveredGroup);
  hoveredGroupRef.current = hoveredGroup;
  // VAR-172: the groups an @import line is drawn to while the chains are shown. Kept
  // here so a re-layout that rebuilds the groups keeps their outline.
  const chainedGroupsRef = useRef<ReadonlySet<string>>(new Set());

  const columnIdAt = useCallback((level: number) => tiersOf(columnsRef.current)[level]?.id ?? String(level), []);

  /** How the cards of a column are grouped; none unless it is sorted Explicit. */
  const groupingFor = useCallback((level: number): Grouping | undefined => {
    if ((sortModeRef.current.get(level) ?? DEFAULT_SORT_MODE) !== 'explicit') { return undefined; }
    const columnId = columnIdAt(level);
    return {
      fileOf: id => fileKeyOfCard(id, collectionMapRef.current, tokenMapRef.current),
      isCollapsed: key => {
        const full = groupStateKey(columnId, key);
        return collapsedGroupsRef.current.has(full) && !autoOpenRef.current.has(full);
      },
    };
  }, [columnIdAt]);

  const fileTotals = useMemo(
    () => tokensPerFile([...viewTokens, ...viewCollections.flatMap(c => c.tokens)]),
    [viewTokens, viewCollections],
  );

  // A folded group that holds something the user is looking at opens while they do: a
  // selected card, a highlighted chain, or anything a search has left on the canvas.
  const autoOpenKeys = useMemo(() => {
    if (collapsedGroups.size === 0) { return new Set<string>(); }
    const cards = [
      ...filteredIndividualTokens.map(t => ({ id: t.name, level: t.level })),
      ...filteredCollections.map(c => ({ id: c.id, level: c.level })),
    ].filter(c => sortModeOf(c.level) === 'explicit');
    let active: ReadonlySet<string> | 'all';
    if (searchQuery.trim() !== '') {
      active = 'all';
    } else {
      const set = new Set([...selectedNodeIds, ...selectedCollectionIds]);
      if (ghosts.ghostIds || ghosts.hiddenIds) {
        for (const c of cards) { if (!ghosts.ghostIds?.has(c.id) && !ghosts.hiddenIds?.has(c.id)) { set.add(c.id); } }
      }
      active = set;
    }
    return groupsToOpen(
      cards.flatMap(c => {
        const key = fileKeyOfCard(c.id, collectionMap, tokenMap);
        return key === undefined ? [] : [{ id: c.id, groupKey: groupStateKey(tiers[c.level]?.id ?? String(c.level), key) }];
      }),
      collapsedGroups, active,
    );
  }, [collapsedGroups, filteredIndividualTokens, filteredCollections, sortModeOf, searchQuery, selectedNodeIds, selectedCollectionIds,
      ghosts, collectionMap, tokenMap, tiers]);
  autoOpenRef.current = autoOpenKeys;
  // The layout effects re-run when the set of groups held open changes, not on every selection.
  const autoOpenSig = useMemo(() => [...autoOpenKeys].sort().join('\n'), [autoOpenKeys]);

  /**
   * The chevron: fold or unfold one group, or with Ctrl/⌘ every group of the column. Opening a
   * group a selection is holding open by itself is the user's own opening, so it stays.
   */
  const handleToggleFileGroup = useCallback((level: number, key: string, all: boolean) => {
    foldTouched.current = true;
    const columnId = columnIdAt(level);
    const full = groupStateKey(columnId, key);
    const wasFolded = collapsedGroupsRef.current.has(full) && !autoOpenRef.current.has(full);
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      const keys = all ? (groupBlocksRef.current.get(level) ?? []).map(b => groupStateKey(columnId, b.key)) : [full];
      for (const k of keys) {
        if (all ? wasFolded : prev.has(k)) { next.delete(k); } else { next.add(k); }
      }
      return next;
    });
  }, [columnIdAt]);
  const handleCyclePath = useCallback(() => setPathDisplay(m => PATH_DISPLAY_CYCLE[m]), []);

  /** The nodes of the groups the last layout made, and the cards they fold away (card → group). */
  const buildGroupLayer = useCallback(() => {
    const folded = new Map<string, string>();
    const nodes: Node<FileGroupNodeData>[] = [];
    cardGroupRef.current = new Map();
    for (const [level, blocks] of groupBlocksRef.current) {
      for (const block of blocks) { for (const id of block.ids) { cardGroupRef.current.set(id, groupNodeId(level, block.key)); } }
      for (const [id, group] of foldedInto(level, blocks, collectionMapRef.current)) { folded.set(id, group); }
      nodes.push(...groupNodes({
        level, blocks, x: colXRef.current[level] ?? level * COL_WIDTH, cardWidth: cardWidthOf(level),
        collections: collectionMapRef.current, totals: fileTotals, pathMode: pathDisplayRef.current,
        hoveredId: hoveredGroupRef.current, chained: chainedGroupsRef.current,
        onToggle: handleToggleFileGroup, onCyclePath: handleCyclePath,
      }));
    }
    return { folded, nodes };
  }, [cardWidthOf, fileTotals, handleToggleFileGroup, handleCyclePath]);

  /** The pointer is over a card or a panel: the whole group it belongs to takes the hover tint (VAR-128). */
  const handleNodeMouseEnter = useCallback((_e: React.MouseEvent, node: Node) => {
    setHoveredGroup(node.id.startsWith('fg:') ? node.id : cardGroupRef.current.get(node.id) ?? null);
  }, []);
  const handleNodeMouseLeave = useCallback(() => setHoveredGroup(null), []);

  // Bottom-Y per column — drives the overlay's lower "+ New token" button position.
  const bottomYByLevel = useMemo(() => {
    const ctx = { collectionMap, expandedCollections, tokenMap, collapsedComposites };
    const bottoms = columnBottoms(maxLevel, filteredIndividualTokens, filteredCollections, ghosts.hiddenIds, ctx);
    // An Explicit column also holds each group's label row and close, and a folded group is one row.
    const groupedBottomOf = (level: number): number | undefined => {
      if (sortModeOf(level) !== 'explicit') { return undefined; }
      const columnId = tiers[level]?.id ?? String(level);
      const slot = (id: string) => slotHeight(id, collectionMap, expandedCollections, tokenMap, collapsedComposites);
      const ids = [
        ...filteredIndividualTokens.filter(t => t.level === level).map(t => t.name),
        ...filteredCollections.filter(c => c.level === level).map(c => c.id),
      ].filter(id => !ghosts.hiddenIds?.has(id));
      if (ids.length === 0) { return undefined; }
      return groupedBottom(
        ids.map(id => ({ key: fileKeyOfCard(id, collectionMap, tokenMap), slot: slot(id) })),
        key => { const full = groupStateKey(columnId, key); return collapsedGroups.has(full) && !autoOpenKeys.has(full); },
        FILE_GROUP_HEADER_H, FILE_GROUP_FOOTER_H, FILE_GROUP_COLLAPSED_SLOT,
      );
    };
    for (let level = 0; level <= maxLevel; level++) {
      const grouped = groupedBottomOf(level);
      if (grouped !== undefined) { bottoms.set(level, Math.max(ROW_HEIGHT, grouped)); }
    }
    // A token being created takes the next row, so the lower "+" sits below it.
    if (newTokenDraft) {
      const top = groupedBottomOf(newTokenDraft.level)
        ?? newCardTop(newTokenDraft.level, filteredIndividualTokens, filteredCollections, ghosts.hiddenIds, ctx);
      bottoms.set(newTokenDraft.level, top + ROW_HEIGHT);
    }
    return bottoms;
  }, [filteredIndividualTokens, filteredCollections, collectionMap, expandedCollections, collapsedComposites, maxLevel, tokenMap, ghosts, newTokenDraft,
      sortModeOf, tiers, collapsedGroups, autoOpenKeys]);

  // Column layout: y for every node, stacked from the top. Hidden nodes drop
  // out of the order first (VAR-131) so "hide ghosts" closes the gaps rather
  // than leaving holes. Nothing is removed from columnOrderRef — the filter is
  // applied here, at layout time, so turning it off restores every slot.
  const layoutColumns = useCallback((hiddenIds: Set<string> | null) => {
    const { y, groups } = layoutColumnsWithGroups(
      maxLevel, level => columnOrderRef.current.get(level) ?? [], hiddenIds,
      { collectionMap, expandedCollections, tokenMap, collapsedComposites }, groupingFor,
    );
    groupBlocksRef.current = groups;
    return y;
  }, [maxLevel, collectionMap, expandedCollections, tokenMap, collapsedComposites, groupingFor]);

  // Fold / unfold a composite card's parameter rows (VAR-160).
  const handleToggleComposite = useCallback((name: string) => {
    foldTouched.current = true;
    setCollapsedComposites(prev => {
      const next = new Set(prev);
      if (next.has(name)) { next.delete(name); } else { next.add(name); }
      return next;
    });
  }, []);

  // Toggle a collection open / closed (CN-7)
  const handleToggleCollection = useCallback((id: string) => {
    foldTouched.current = true;
    setExpandedCollections(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }, []);

  // handleFieldChange is defined before RF state so it can seed the initial nodes
  const handleFieldChange = useCallback((
    tokenName: string, field: 'name' | 'value', newValue: string,
    /** The variant's declaration this edit is for, when the card is one of a token's variants rather than the token's own. */
    scope?: { selector: string; theme?: string; oldValue: string },
  ) => {
    // Capture old value before optimistic update (members may live inside collections)
    // Under a variant filter the card stands for that variant's declaration.
    const selector = field === 'value' ? scope?.selector ?? viewScopesRef.current?.get(tokenName) : undefined;
    const currentToken = (selector !== undefined ? tokenMapRef.current.get(tokenName) : undefined)
      ?? graphRef.current.tokens.find(t => t.name === tokenName)
      ?? graphRef.current.collections.flatMap(c => c.tokens).find(t => t.name === tokenName);
    const oldValue = field === 'value'
      ? scope?.oldValue ?? currentToken?.rawValue ?? ''
      : currentToken?.name ?? tokenName;
    const theme = field === 'value' ? scope?.theme : undefined;

    // Optimistically update local graph so the field retains the entered value
    // immediately. Value edits also re-derive refs (edges) and category (type)
    // so linking `var(--x)` or changing #fff → 8px reflects instantly.
    // Renames additionally rewrite every consumer's var(--old) → var(--new),
    // mirroring what the extension does on disk, so each edge stays intact.
    setGraph(g => applyTokenEdit(g, tokenName, field, newValue, selector));
    if (field === 'name') {
      setPinnedTokens(prev => renamePin(prev, tokenName, newValue));
      setManualPins(prev => { const next = renamePin(prev, tokenName, newValue); if (next !== prev) { manualPinsTouched.current = true; } return next; });
    }

    setUndoStack(s => [...s, { kind: 'field', tokenName, field, oldValue, newValue, ...(selector !== undefined ? { selector } : {}), ...(theme !== undefined ? { theme } : {}) }]);
    setRedoStack([]);
    setDirtyTokens(prev => new Set([...prev, tokenName]));

    vscode?.postMessage({
      type:      field === 'name' ? 'renameToken' : 'updateTokenValue',
      tokenName,
      newValue,
      ...(selector !== undefined ? { selector } : {}),
      ...(theme !== undefined ? { theme } : {}),
    });
  }, []);

  /**
   * A composite field that lives beside the CSS value — a font's JSON-only
   * letterSpacing (VAR-159). Optimistic like a value edit, with its own undo
   * entry; the host writes it into the typography `$value`.
   */
  const handleCompositeFieldChange = useCallback((tokenName: string, field: string, value: string) => {
    const token    = graphRef.current.tokens.find(t => t.name === tokenName);
    const oldValue = token?.compositeFields?.[field] ?? '';
    if (oldValue === value) { return; }
    setGraph(g => withCompositeField(g, tokenName, field, value));
    vscode?.postMessage({ type: 'updateCompositeField', tokenName, field, value });
    setUndoStack(st => [...st, { kind: 'compositeField', tokenName, field, oldValue, newValue: value }]);
    setRedoStack([]);
  }, []);

  /**
   * Every change to one parameter of a composite — typed, bound by a dropped
   * connector, or unbound by cutting its edge — goes through here, so the
   * model's check (a refused font weight, say) applies to all of them.
   */
  const applyCompositeEdit = useCallback((tokenName: string, role: string, value: string) => {
    const token = tokenMapRef.current.get(tokenName);
    if (!token) { return; }
    const r = compositeEdit(token, role, value);
    if (r.kind === 'error') { showToast({ severity: 'warning', message: r.reason, duration: 5000 }); return; }
    if (r.kind === 'field') { handleCompositeFieldChange(tokenName, role, r.value); }
    else { handleFieldChange(tokenName, 'value', r.value); }
  }, [handleFieldChange, handleCompositeFieldChange, showToast]);


  const handleUndo = useCallback(() => {
    setUndoStack(prev => {
      if (prev.length === 0) return prev;
      const entry = prev[prev.length - 1];
      const rest  = prev.slice(0, -1);

      if (entry.kind === 'duplicate') {
        // Undo a duplicate: the copy goes, in the file and on the canvas.
        setGraph(g => ({ ...g, tokens: g.tokens.filter(t => t.name !== entry.token.name) }));
        setRedoStack(r => [...r, entry]);
        vscode?.postMessage({ type: 'deleteToken', tokenName: entry.token.name });
        return rest;
      }

      if (entry.kind === 'delete') {
        // Undo a deletion: re-insert the token locally after its original
        // neighbour, and ask the extension to restore the declaration.
        setGraph(g => {
          const tokens = [...g.tokens];
          const anchorIdx = entry.anchorName
            ? tokens.findIndex(t => t.name === entry.anchorName)
            : -1;
          tokens.splice(anchorIdx === -1 ? tokens.length : anchorIdx + 1, 0, entry.token);
          return { ...g, tokens };
        });
        setRedoStack(r => [...r, entry]);
        vscode?.postMessage({
          type:       'restoreToken',
          tokenName:  entry.token.name,
          value:      entry.token.rawValue,
          file:       entry.token.file,
          anchorName: entry.anchorName,
        });
        return rest;
      }

      if (entry.kind === 'deleteArray') {
        // Undo an array deletion: bring the collection and its members back,
        // and restore all declarations in one extension write.
        setGraph(g => {
          const tokens = [...g.tokens];
          const anchorIdx = entry.anchorName
            ? tokens.findIndex(t => t.name === entry.anchorName)
            : -1;
          tokens.splice(anchorIdx === -1 ? tokens.length : anchorIdx + 1, 0, ...entry.tokens);
          return { ...g, tokens, collections: [...g.collections, entry.collection] };
        });
        setRedoStack(r => [...r, entry]);
        vscode?.postMessage({
          type:       'restoreTokens',
          decls:      entry.tokens.map(t => ({ name: t.name, value: t.rawValue })),
          file:       entry.tokens[0].file,
          anchorName: entry.anchorName,
        });
        return rest;
      }

      if (entry.kind === 'deleteBulk') {
        // Undo a bulk delete: splice each run back in after its own anchor.
        // Anchors always reference a SURVIVING token, so splice order across
        // runs doesn't matter — each anchor's index is re-resolved fresh.
        setGraph(g => {
          const tokens = [...g.tokens];
          for (const run of entry.runs) {
            const anchorIdx = run.anchorName ? tokens.findIndex(t => t.name === run.anchorName) : -1;
            tokens.splice(anchorIdx === -1 ? tokens.length : anchorIdx + 1, 0, ...run.tokens);
          }
          return { ...g, tokens };
        });
        setRedoStack(r => [...r, entry]);
        for (const run of entry.runs) {
          vscode?.postMessage({
            type:       'restoreTokens',
            decls:      run.tokens.map(t => ({ name: t.name, value: t.rawValue })),
            file:       run.file,
            anchorName: run.anchorName,
          });
        }
        return rest;
      }

      if (entry.kind === 'promote') {
        // Undo a tier-override change: re-send each token's PRIOR override
        // (or remove it if none existed). No local graph mutation — like the
        // forward action, this relies on the extension's re-pushed graph.
        setRedoStack(r => [...r, entry]);
        for (const c of entry.changes) postTierLevel(c.tokenName, c.oldLevel);
        return rest;
      }

      if (entry.kind === 'converter') {
        setRedoStack(r => [...r, entry]);
        postConverterChange(entry.id, entry.change, 'undo');
        // The converter that lost its output to a new one gets it back.
        if (entry.displaced) { postConverterEnd(entry.displaced.id, 'target', entry.displaced.ref); }
        return rest;
      }

      if (entry.kind === 'converterEnd') {
        setRedoStack(r => [...r, entry]);
        postConverterEnd(entry.id, entry.end, entry.from);
        if (entry.displaced) { postConverterEnd(entry.displaced.id, 'target', entry.displaced.ref); }
        return rest;
      }

      if (entry.kind === 'compositeField') {
        setRedoStack(r => [...r, entry]);
        setGraph(g => withCompositeField(g, entry.tokenName, entry.field, entry.oldValue));
        vscode?.postMessage({ type: 'updateCompositeField', tokenName: entry.tokenName, field: entry.field, value: entry.oldValue });
        return rest;
      }

      if (entry.kind === 'pins') {
        manualPinsTouched.current = true;
        setManualPins(p => new Set([...p, ...entry.names]));
        setRedoStack(r => [...r, entry]);
        return rest;
      }

      if (entry.kind === 'fileOp') {
        vscode?.postMessage({ type: 'revertFileOp', opId: entry.opId, direction: 'undo' });
        setRedoStack(r => [...r, entry]);
        return rest;
      }

      if (entry.kind === 'column') {
        // Undo a column move/merge: tokens back to their prior overrides, and
        // the per-column titles/sort/widths/order back to the snapshot.
        setRedoStack(r => [...r, entry]);
        if (entry.changes.length > 0) {
          setGraph(g => applyLevels(g, entry.revert));
          postTierLevels(entry.changes, 'oldLevel');
        }
        applyColumnView(entry.before);
        return rest;
      }

      // Undo of a rename must target the token's CURRENT name (the new one).
      const target = entry.field === 'name' ? entry.newValue : entry.tokenName;
      setGraph(g => applyTokenEdit(g, target, entry.field, entry.oldValue, entry.selector));

      setRedoStack(r => [...r, entry]);

      // Token is clean again only when no remaining undo entries reference it
      if (!rest.some(e => e.kind === 'field' && e.tokenName === entry.tokenName)) {
        setDirtyTokens(d => {
          const next = new Set(d);
          next.delete(entry.tokenName);
          return next;
        });
      }

      vscode?.postMessage({
        type:      entry.field === 'name' ? 'renameToken' : 'updateTokenValue',
        tokenName: target,
        newValue:  entry.oldValue,
        ...(entry.selector !== undefined ? { selector: entry.selector } : {}),
        ...(entry.theme !== undefined ? { theme: entry.theme } : {}),
      });

      return rest;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack(prev => {
      if (prev.length === 0) return prev;
      const entry = prev[prev.length - 1];
      const rest  = prev.slice(0, -1);

      if (entry.kind === 'duplicate') {
        // Redo: duplicate again under the same name, in the same place.
        placeCopyAfter(entry.sourceName, entry.token.name);
        setGraph(g => withTokenAfter(g, entry.sourceName, entry.token));
        setUndoStack(s => [...s, entry]);
        vscode?.postMessage({ type: 'duplicateToken', tokenName: entry.sourceName, newName: entry.token.name });
        return rest;
      }

      if (entry.kind === 'delete') {
        // Redo a deletion: remove locally again and re-post the delete.
        setGraph(g => ({ ...g, tokens: g.tokens.filter(t => t.name !== entry.token.name) }));
        setUndoStack(s => [...s, entry]);
        vscode?.postMessage({ type: 'deleteToken', tokenName: entry.token.name });
        return rest;
      }

      if (entry.kind === 'deleteArray') {
        const names = new Set(entry.tokens.map(t => t.name));
        setGraph(g => ({
          ...g,
          tokens:      g.tokens.filter(t => !names.has(t.name)),
          collections: g.collections.filter(c => c.id !== entry.collection.id),
        }));
        setUndoStack(s => [...s, entry]);
        vscode?.postMessage({ type: 'deleteArray', tokenNames: [...names] });
        return rest;
      }

      if (entry.kind === 'deleteBulk') {
        const names = new Set(entry.runs.flatMap(r => r.tokens.map(t => t.name)));
        setGraph(g => ({ ...g, tokens: g.tokens.filter(t => !names.has(t.name)) }));
        setUndoStack(s => [...s, entry]);
        vscode?.postMessage({ type: 'deleteArray', tokenNames: [...names] });
        return rest;
      }

      if (entry.kind === 'promote') {
        // Redo: re-apply each token's NEW override (or remove it, for a reset).
        setUndoStack(s => [...s, entry]);
        for (const c of entry.changes) postTierLevel(c.tokenName, c.newLevel);
        return rest;
      }

      if (entry.kind === 'converter') {
        setUndoStack(s => [...s, entry]);
        postConverterChange(entry.id, entry.change, 'redo');
        if (entry.displaced) { postConverterEnd(entry.displaced.id, 'target', null); }
        return rest;
      }

      if (entry.kind === 'converterEnd') {
        setUndoStack(s => [...s, entry]);
        postConverterEnd(entry.id, entry.end, entry.to);
        return rest;
      }

      if (entry.kind === 'compositeField') {
        setUndoStack(s => [...s, entry]);
        setGraph(g => withCompositeField(g, entry.tokenName, entry.field, entry.newValue));
        vscode?.postMessage({ type: 'updateCompositeField', tokenName: entry.tokenName, field: entry.field, value: entry.newValue });
        return rest;
      }

      if (entry.kind === 'pins') {
        manualPinsTouched.current = true;
        setManualPins(p => { const next = new Set(p); for (const n of entry.names) { next.delete(n); } return next; });
        setUndoStack(s => [...s, entry]);
        return rest;
      }

      if (entry.kind === 'fileOp') {
        vscode?.postMessage({ type: 'revertFileOp', opId: entry.opId, direction: 'redo' });
        setUndoStack(s => [...s, entry]);
        return rest;
      }

      if (entry.kind === 'column') {
        setUndoStack(s => [...s, entry]);
        if (entry.changes.length > 0) {
          setGraph(g => applyLevels(g, entry.changes));
          postTierLevels(entry.changes, 'newLevel');
        }
        applyColumnView(entry.after);
        return rest;
      }

      setGraph(g => applyTokenEdit(g, entry.tokenName, entry.field, entry.newValue, entry.selector));

      setUndoStack(s => [...s, entry]);
      setDirtyTokens(d => new Set([...d, entry.tokenName]));

      vscode?.postMessage({
        type:      entry.field === 'name' ? 'renameToken' : 'updateTokenValue',
        tokenName: entry.tokenName,
        newValue:  entry.newValue,
        ...(entry.selector !== undefined ? { selector: entry.selector } : {}),
        ...(entry.theme !== undefined ? { theme: entry.theme } : {}),
      });

      return rest;
    });
  }, []);

  const handleSave = useCallback(() => {
    vscode?.postMessage({ type: 'save' });
    setUndoStack([]);
    setRedoStack([]);
    setDirtyTokens(new Set());
  }, []);

  // ── Bulk context-menu actions (multi-selection) ─────────────────────────────
  // Same loop-and-postMessage idiom as handlePromoteArray/handleResetArray
  // (per-array-member bulk ops), extended to an arbitrary set of selected
  // token names instead of one array's members.

  /** Bulk promote/demote: each token moves by its OWN current level (looked
   *  up fresh), so a selection spanning columns doesn't misapply one shared level.
   *  Pushes one 'promote' undo entry covering every token actually changed. */
  const handleBulkPromote = useCallback((tokenNames: string[], dir: 1 | -1) => {
    const overrides = graphRef.current.tierOverrides ?? {};
    const changes: Array<{ tokenName: string; oldLevel?: number; newLevel?: number }> = [];
    for (const name of tokenNames) {
      const tok = graphRef.current.tokens.find(t => t.name === name)
        ?? graphRef.current.collections.flatMap(c => c.tokens).find(t => t.name === name);
      if (!tok) continue;
      if (dir === 1 && tok.level >= 2) continue;   // already at max tier
      if (dir === -1 && tok.level <= 0) continue;  // already at min tier
      const newLevel = tok.level + dir;
      changes.push({ tokenName: name, oldLevel: overrides[name], newLevel });
      postTierLevel(name, newLevel);
    }
    if (changes.length === 0) return;
    setUndoStack(s => [...s, { kind: 'promote', changes }]);
    setRedoStack([]);
  }, []);

  /**
   * Move tokens to an exact tier (VAR-31). The menu's promote/demote steps by
   * one; a sideways drag already knows which column it was dropped on, so it
   * sets the level outright — including past level 2, into a column the user
   * added for the purpose.
   */
  const promoteToLevel = useCallback((tokenNames: string[], newLevel: number) => {
    const overrides = graphRef.current.tierOverrides ?? {};
    const changes: Array<{ tokenName: string; oldLevel?: number; newLevel?: number }> = [];
    for (const name of tokenNames) {
      const tok = graphRef.current.tokens.find(t => t.name === name)
        ?? graphRef.current.collections.flatMap(c => c.tokens).find(t => t.name === name);
      if (!tok || tok.level === newLevel) { continue; }
      changes.push({ tokenName: name, oldLevel: overrides[name], newLevel });
      postTierLevel(name, newLevel);
    }
    if (changes.length === 0) { return false; }
    setUndoStack(s => [...s, { kind: 'promote', changes }]);
    setRedoStack([]);
    return true;
  }, []);

  const promoteToLevelRef = useRef(promoteToLevel);
  useEffect(() => { promoteToLevelRef.current = promoteToLevel; }, [promoteToLevel]);

  const handleBulkResetOverride = useCallback((tokenNames: string[]) => {
    const overrides = graphRef.current.tierOverrides ?? {};
    const changes = tokenNames
      .filter(name => overrides[name] !== undefined)
      .map(name => ({ tokenName: name, oldLevel: overrides[name], newLevel: undefined as number | undefined }));
    if (changes.length === 0) return;
    for (const c of changes) postTierLevel(c.tokenName, undefined);
    setUndoStack(s => [...s, { kind: 'promote', changes }]);
    setRedoStack([]);
  }, []);

  /**
   * "Remap as…" — force a token's category away from what name/value inference
   * would produce. The extension resets the raw value to `initial` (same
   * type-safe reset used when severing a ref) AND records a persistent type
   * override in the sidecar, then pushes back a fresh graph — so the new type
   * sticks across reloads and reference-connection type checks (TOK-36) see
   * the override immediately instead of re-inferring from the reset value.
   */
  const handleBulkRemapType = useCallback((tokenNames: string[], newType: RemapCategory) => {
    setDirtyTokens(prev => new Set([...prev, ...tokenNames]));
    for (const name of tokenNames) {
      vscode?.postMessage({ type: 'remapTokenType', tokenName: name, newType });
    }
  }, []);

  /**
   * Bulk delete: one local undo entry, one extension write. Deleted tokens
   * are grouped into contiguous per-file runs (in document order) so the
   * Undo path can restore each run as a single ordered batch — see the
   * 'deleteBulk' HistoryEntry comment for why runs (not per-token anchors)
   * are necessary for a correct round-trip.
   */
  const handleDeleteBulk = useCallback((tokenNames: string[]) => {
    const allTokens = graphRef.current.tokens;
    const nameSet   = new Set(tokenNames);
    if (!allTokens.some(t => nameSet.has(t.name))) return;

    const runs: Array<{ file: string; tokens: TokenEntry[]; anchorName?: string }> = [];
    let prevDeleted = false;
    for (let i = 0; i < allTokens.length; i++) {
      const t = allTokens[i];
      if (!nameSet.has(t.name)) { prevDeleted = false; continue; }
      const last = runs[runs.length - 1];
      if (prevDeleted && last && last.file === t.file) {
        last.tokens.push(t);
      } else {
        let anchorName: string | undefined;
        for (let j = i - 1; j >= 0; j--) {
          if (allTokens[j].file === t.file && !nameSet.has(allTokens[j].name)) {
            anchorName = allTokens[j].name; break;
          }
        }
        runs.push({ file: t.file, tokens: [t], anchorName });
      }
      prevDeleted = true;
    }
    if (runs.length === 0) return;

    setGraph(g => ({ ...g, tokens: g.tokens.filter(t => !nameSet.has(t.name)) }));
    setUndoStack(s => [...s, { kind: 'deleteBulk', runs }]);
    setRedoStack([]);
    setSelectedNodeIds([]);
    vscode?.postMessage({ type: 'deleteArray', tokenNames: [...nameSet] });
  }, []);

  // ── Context menu + promote/group handlers (TOK-23/7/2) ─────────────────────

  /** Right-click on a token or array node — position and record menu target. */
  const handleNodeContextMenu = useCallback((e: React.MouseEvent, node: Node) => {
    e.preventDefault();
    if (isTokenNode(node)) {
      const data = node.data as TokenNodeData;
      setContextMenu({ x: e.clientX, y: e.clientY, tokenName: data.name, level: data.level });
    } else if (node.type === 'collectionNode') {
      const data = node.data as CollectionNodeData;
      setContextMenu({ x: e.clientX, y: e.clientY, tokenName: '', level: data.level, arrayId: data.id });
    } else if (node.type === 'converterNode') {
      const data = node.data as ConverterNodeData;
      if (data.converterId) { setContextMenu({ x: e.clientX, y: e.clientY, tokenName: '', level: 0, converterId: data.converterId }); }
    }
  }, []);

  /**
   * Right-click on the box xyflow keeps drawn around a drag-selection. That box
   * sits on top of the selected nodes with pointer-events on, so the click never
   * reaches `onNodeContextMenu` and the browser's native Cut/Copy/Paste menu
   * opens instead (VAR-125). Anchor the app's own menu on the first selected
   * token: the token menu already turns bulk when its token is part of a
   * multi-selection, so every action applies to the whole selection.
   */
  const handleSelectionContextMenu = useCallback((e: React.MouseEvent, selected: Node[]) => {
    e.preventDefault();
    const tokenNode = selected.find(isTokenNode);
    if (tokenNode) {
      const data = tokenNode.data as TokenNodeData;
      setContextMenu({ x: e.clientX, y: e.clientY, tokenName: data.name, level: data.level });
      return;
    }
    const collectionNodes = selected.filter(n => n.type === 'collectionNode');
    if (collectionNodes.length === 1) {
      const data = collectionNodes[0].data as CollectionNodeData;
      setContextMenu({ x: e.clientX, y: e.clientY, tokenName: '', level: data.level, arrayId: data.id });
    }
    // Several arrays and no tokens: no bulk verbs for that yet — but still no
    // native menu, which offers nothing useful on the canvas.
  }, []);

  // ── Array-level context-menu actions ────────────────────────────────────────
  // Arrays get the same verbs as single tokens; tier moves reuse the existing
  // per-token override message for every member.

  const arrayMembers = useCallback((arrayId: string): TokenEntry[] => {
    const coll = graphRef.current.collections.find(c => c.id === arrayId);
    return coll ? coll.tokens : [];
  }, []);

  const handlePromoteArray = useCallback((arrayId: string, level: number, dir: 1 | -1) => {
    const target = Math.max(0, level + dir);
    const overrides = graphRef.current.tierOverrides ?? {};
    const members = arrayMembers(arrayId);
    if (members.length === 0) return;
    const changes = members.map(t => ({ tokenName: t.name, oldLevel: overrides[t.name], newLevel: target }));
    for (const c of changes) postTierLevel(c.tokenName, c.newLevel);
    setUndoStack(s => [...s, { kind: 'promote', changes }]);
    setRedoStack([]);
  }, [arrayMembers]);

  const handleResetArray = useCallback((arrayId: string) => {
    const overrides = graphRef.current.tierOverrides ?? {};
    const changes = arrayMembers(arrayId)
      .filter(t => overrides[t.name] !== undefined)
      .map(t => ({ tokenName: t.name, oldLevel: overrides[t.name], newLevel: undefined as number | undefined }));
    if (changes.length === 0) return;
    for (const c of changes) postTierLevel(c.tokenName, undefined);
    setUndoStack(s => [...s, { kind: 'promote', changes }]);
    setRedoStack([]);
  }, [arrayMembers]);

  /** "Ungroup" — dissolve a collection into individual tokens. Pure view-model
   *  change: the extension never touches the CSS var() declarations that made
   *  up the array, only stops grouping them. */
  const handleUngroupArray = useCallback((arrayId: string) => {
    vscode?.postMessage({ type: 'ungroupCollection', id: arrayId });
  }, []);

  /** Add one or more individual tokens to an existing collection — the
   *  extension moves their declarations to the end of the array's block. */
  const handleAddToCollection = useCallback((tokenNames: string[], collectionId: string) => {
    vscode?.postMessage({ type: 'addTokensToCollection', tokenNames, collectionId });
  }, []);

  /**
   * "Regenerate shades" — re-run the Culori ramp generator over a colour array
   * that already exists. Opens the same modal as the create flow, seeded from
   * this set: its current members, their step numbers, and their resolved
   * colours (following refs, so a semantic alias still yields a literal).
   */
  const handleRegenerateArray = useCallback((arrayId: string) => {
    const coll = graphRef.current.collections.find(c => c.id === arrayId);
    if (!coll) { return; }
    const target = rampTargetOf(coll, tokenMap);
    if (!target) { return; }

    // A set generated before opens with what it was generated with (VAR-33).
    const saved = generatorOf(graphRef.current.converters, arrayId);
    // The seed's colour where the set is declared: a light set opens on the light seed.
    const seedColour = saved?.seed ? toHex(seedColourFor(saved.seed, coll, graphRef.current) ?? '') : saved?.seedColour;
    setRampSeed(saved?.params && seedColour
      ? { cardId: arrayId, ...(saved.seed ? { token: saved.seed } : {}), colour: seedColour, params: withSetSteps(saved.params, target.tokens) }
      : { cardId: arrayId });
    setRampTarget(target);
    setRampModalOpen(true);
  }, [tokenMap]);

  /**
   * "Regenerate spacing set" — re-run the scale generator over a spacing array
   * that already exists. Mirrors handleRegenerateArray: same modal-opening
   * shape, resolving each member's numeric value (and unit) instead of colour.
   */
  const handleRegenerateSpacingArray = useCallback((arrayId: string) => {
    const coll = graphRef.current.collections.find(c => c.id === arrayId);
    if (!coll) { return; }

    const target = spacingTargetOf(coll, tokenMap);
    if (!target) { return; }
    setSpacingRegenTarget(target);
    setSpacingModalOpen(true);
  }, [tokenMap]);

  /** Delete a whole array: one file write, one undo entry. */
  const handleDeleteArray = useCallback((arrayId: string) => {
    const coll = graphRef.current.collections.find(c => c.id === arrayId);
    if (!coll || coll.tokens.length === 0) return;
    const members = coll.tokens;
    const memberNames = new Set(members.map(t => t.name));

    // Anchor = nearest preceding token in the same file before the first member.
    const tokens = graphRef.current.tokens;
    const firstIdx = tokens.findIndex(t => memberNames.has(t.name));
    let anchorName: string | undefined;
    for (let i = firstIdx - 1; i >= 0; i--) {
      if (tokens[i].file === members[0].file && !memberNames.has(tokens[i].name)) {
        anchorName = tokens[i].name; break;
      }
    }

    setGraph(g => ({
      ...g,
      tokens:      g.tokens.filter(t => !memberNames.has(t.name)),
      collections: g.collections.filter(c => c.id !== arrayId),
    }));
    setUndoStack(s => [...s, { kind: 'deleteArray', tokens: members, collection: coll, anchorName }]);
    setRedoStack([]);
    vscode?.postMessage({ type: 'deleteArray', tokenNames: members.map(t => t.name) });
  }, []);

  /**
   * A set member's actions in the panel. Delete removes the variable and writes its
   * value into every token that read it; Unlink takes it out of the set and moves its
   * declaration under the set. The host does the writing and records it, so Undo
   * hands the files back as they were.
   */
  const handleSetMemberAction = useCallback((action: 'delete' | 'unlink', tokenName: string, collectionId: string) => {
    const opId = `${action}:${tokenName}:${Date.now()}`;
    setUndoStack(s => [...s, { kind: 'fileOp', opId }]);
    setRedoStack([]);
    vscode?.postMessage(action === 'delete'
      ? { type: 'deleteSetMember', tokenName, opId }
      : { type: 'unlinkSetMember', tokenName, collectionId, opId });
  }, []);

  /** "Delete" — removes the declaration; reversible via the app's Undo (and VS Code's). */
  const handleDeleteToken = useCallback((tokenName: string) => {
    const tokens = graphRef.current.tokens;
    const idx    = tokens.findIndex(t => t.name === tokenName);
    if (idx === -1) return;
    const token = tokens[idx];

    // Anchor = nearest preceding token in the same file, so Undo restores in place.
    let anchorName: string | undefined;
    for (let i = idx - 1; i >= 0; i--) {
      if (tokens[i].file === token.file) { anchorName = tokens[i].name; break; }
    }

    setGraph(g => ({ ...g, tokens: g.tokens.filter(t => t.name !== tokenName) }));
    setUndoStack(s => [...s, { kind: 'delete', token, anchorName }]);
    setRedoStack([]);
    vscode?.postMessage({ type: 'deleteToken', tokenName });
  }, []);

  /**
   * Put a duplicate's card straight under its original. Column order is kept
   * per level and would otherwise append a new token at the bottom.
   */
  const placeCopyAfter = useCallback((sourceName: string, copyName: string) => {
    const after = (order: string[]) => {
      const at = order.indexOf(sourceName);
      if (at === -1) { return undefined; }
      const next = order.filter(id => id !== copyName);
      next.splice(at + 1, 0, copyName);
      return next;
    };
    for (const store of [columnOrderRef.current, explicitOrderRef.current]) {
      for (const [level, order] of store) {
        const next = after(order);
        if (next) { store.set(level, next); }
      }
    }
    // A Workbench order is the user's own arrangement: the copy goes under its original there too.
    let cols = columnsRef.current;
    for (const tier of tiersOf(cols)) {
      const next = tier.workbenchOrder && after(tier.workbenchOrder);
      if (next) { cols = patchColumn(cols, tier.id, { workbenchOrder: next }); }
    }
    if (cols !== columnsRef.current) { commitColumns(cols); }
  }, [commitColumns]);

  /**
   * "Duplicate token": a copy with the same value, written on the line after
   * the original in the same file (the next key of its group, in JSON). The
   * name is picked here so Undo knows what to remove; the host then opens it
   * for renaming.
   */
  const handleDuplicateToken = useCallback((tokenName: string) => {
    const g      = graphRef.current;
    const source = g.tokens.find(t => t.name === tokenName);
    if (!source) { return; }
    const taken = new Set([...g.tokens.map(t => t.name), ...g.collections.flatMap(c => c.tokens.map(t => t.name))]);
    const copy: TokenEntry = { ...source, name: uniqueCopyName(tokenName, taken) };
    delete copy.jsonPath;                                  // the host derives the copy's own

    placeCopyAfter(tokenName, copy.name);
    setGraph(prev => withTokenAfter(prev, tokenName, copy));
    setUndoStack(st => [...st, { kind: 'duplicate', token: copy, sourceName: tokenName }]);
    setRedoStack([]);
    vscode?.postMessage({ type: 'duplicateToken', tokenName, newName: copy.name });
  }, [placeCopyAfter]);

  /** "Promote with backward chain" — open naming dialog. */
  const handlePromoteChain = useCallback((tokenName: string, level: number) => {
    setPromoteChainFor({ tokenName, level });
    setNewPrimitiveName('');
  }, []);

  /** Confirm the backward-chain promotion after the user enters a primitive name. */
  const handleChainConfirm = useCallback(() => {
    if (!promoteChainFor || !newPrimitiveName.trim()) return;
    const name = newPrimitiveName.trim().startsWith('--')
      ? newPrimitiveName.trim()
      : `--${newPrimitiveName.trim()}`;
    vscode?.postMessage({ type: 'promoteWithChain', tokenName: promoteChainFor.tokenName, newPrimitiveName: name });
    setPromoteChainFor(null);
  }, [promoteChainFor, newPrimitiveName]);

  /** "Group as collection" — open naming dialog. */
  const handleGroupSelected = useCallback(() => {
    setCollectionLabel('');
    setGroupModalOpen(true);
  }, []);

  /** Confirm collection creation after the user names it. */
  const handleCreateGroup = useCallback(() => {
    if (!collectionLabel.trim() || selectedNodeIds.length < 2) return;
    const id = collectionLabel.trim().startsWith('--')
      ? collectionLabel.trim()
      : `--${collectionLabel.trim().replace(/\s+/g, '-')}`;
    vscode?.postMessage({ type: 'createCollection', id, members: selectedNodeIds });
    setGroupModalOpen(false);
    setCollectionLabel('');
  }, [collectionLabel, selectedNodeIds]);

  // ── React Flow state ────────────────────────────────────────────────────────

  const _fbMap = useMemo(() => new Map(graph.tokens.map(t => [t.name, t])), [graph.tokens]);

  const [nodes, setNodes, onNodesChange] = useNodesState(
    buildNodes(graph.tokens, _fbMap, new Map(), handleFieldChange, () => DEFAULT_SORT_MODE)
  );
  // Initial edges use a no-op delete — replaced by the effect below before the user can interact
  const [edges, setEdges, onEdgesChange] = useEdgesState(
    buildEdges(graph.tokens, [], new Map(), () => {})
  );
  // Current edges for callbacks that only get an edge id (edge delete needs the
  // target handle to know which composite parameter it fed).
  // A selected line is raised above the others (and stays under the cards).
  const linesInOrder = useMemo(() => raiseSelected(edges), [edges]);
  const edgesRef = useRef(edges);
  useEffect(() => { edgesRef.current = edges; }, [edges]);

  // Always-current nodes ref for callbacks
  const nodesRef = useRef<Node<TokenNodeData>[]>([]);
  useEffect(() => { nodesRef.current = nodes; }, [nodes]);

  // The group under the pointer takes the hover tint and rises over the lines — only that one.
  useEffect(() => {
    setNodes(nds => {
      let changed = false;
      const next = nds.map(n => {
        if (n.type !== 'fileGroupNode') { return n; }
        const hovered = n.id === hoveredGroup;
        if ((n.data as { hovered?: boolean }).hovered === hovered) { return n; }
        changed = true;
        // Hovered, the group (its panel, or the card it folds into) rises over the lines; it drops back after.
        return { ...n, zIndex: groupZ(hovered), data: { ...n.data, hovered } };
      });
      return changed ? next : nds;
    });
  }, [hoveredGroup, setNodes]);

  // Re-style existing nodes whenever highlight-dependencies ghosting changes —
  // lightweight pass, no full graph/edge rebuild (which would drop edge
  // selection highlights on every canvas selection change).
  useEffect(() => {
    ghostsRef.current = ghosts;
    // Re-pack as well as re-style: hiding a node has to close its gap, and
    // un-hiding has to open it again.
    const yPositions = layoutColumns(ghosts.hiddenIds);
    const groupLayer = buildGroupLayer();
    setNodes(nds => {
    // Converters stay level with the set they write, and clear each other.
    const convYs = stackConverters(
      nds.filter(n => n.type === 'converterNode')
        .filter(n => !ghosts.hiddenIds?.has((n.data as unknown as { targetId: string }).targetId))
        .map(n => ({ id: n.id, y: yPositions.get((n.data as unknown as { targetId: string }).targetId) ?? n.position.y })),
      ROW_HEIGHT,
    );
    const rest = nds.filter(n => n.type !== 'fileGroupNode').map(n => {
      // A converter rides with the set it writes: level with it, gone when it is.
      if (n.type === 'converterNode') {
        const targetId = (n.data as unknown as ConverterNodeData & { targetId: string }).targetId;
        const y = convYs.get(n.id);
        const hidden = ghosts.hiddenIds?.has(targetId) ?? false;
        if (hidden === !!n.hidden && (y === undefined || y === n.position.y)) { return n; }
        return { ...n, hidden, position: y === undefined ? n.position : { ...n.position, y } };
      }
      if (!isTokenNode(n) && n.type !== 'collectionNode') return n;
      // A card for one of a token's variants is hidden and dimmed with the token.
      const name    = tokenNameOf(n);
      const file    = (n.data as { file?: string }).file;
      const dimmed  = activeFiles && activeFiles.size > 0 && !activeFiles.has(file ?? '') && !pinnedRef.current.has(name);
      const chainGhost = ghosts.ghostIds?.has(name) ?? false;
      const ghosted = (dimmed && !ghosts.hiddenIds?.has(name)) || chainGhost;
      // VAR-200: while the isolation is live, a ghost stays clickable so a
      // plain click re-isolates and a modifier-click adds to the isolation.
      const inert   = ghosted && !(chainGhost && !dimmed && ghostsClickableRef.current);
      const y = yPositions.get(n.id);
      return {
        ...n,
        hidden: (ghosts.hiddenIds?.has(name) ?? false) || groupLayer.folded.has(name),
        position: y === undefined || y === n.position.y ? n.position : { ...n.position, y },
        style: {
          ...n.style,
          opacity:       ghosted ? GHOST_OPACITY : undefined,
          pointerEvents: inert ? ('none' as const) : undefined,
        },
      };
    });
    // The groups go first, so they are drawn behind the cards.
    return [...(groupLayer.nodes as unknown as Node<TokenNodeData>[]), ...followVariantCards(rest)];
    });
  }, [ghosts, activeFiles, isolationLock, exemptTokens, setNodes, layoutColumns, buildGroupLayer, autoOpenSig]);

  // VAR-200: hiding the ghosts packs the isolated nodes to the top of their
  // columns, which can leave the view pointing at empty space. Pan (never
  // zoom in) so they are in frame. Fires when ghosts first hide and when the
  // isolation changes with the selection; a locked isolation stays put while
  // its tokens are edited.
  const hadHiddenGhostsRef = useRef(false);
  useEffect(() => {
    const justHidden = hideGhosts && !hadHiddenGhostsRef.current;
    hadHiddenGhostsRef.current = hideGhosts;
    if (!hideGhosts || !ghosts.hiddenIds || ghosts.hiddenIds.size === 0) { return; }
    if (!justHidden && lockedRef.current) { return; }
    // Wait a beat so the repacked positions have landed in React Flow.
    const timer = window.setTimeout(() => {
      const rf = rfInstanceRef.current;
      if (!rf) { return; }
      const shown = nodesRef.current
        .filter(n => !n.hidden && (isTokenNode(n) || n.type === 'collectionNode'))
        .map(n => ({ id: n.id }));
      if (shown.length === 0) { return; }
      rf.fitView({ nodes: shown, padding: 0.2, maxZoom: rf.getZoom(), duration: 400 });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [ghosts, hideGhosts]);

  // TOK-55: select all tokens in one column (ref pattern: setNodes available here, columnLabelNodes isn't)
  selectColumnByLevelRef.current = (level: number) => {
    const colOrderSet = new Set(columnOrderRef.current.get(level) ?? []);
    setNodes(nds => nds.map(n => ({
      ...n,
      selected: isTokenNode(n) && colOrderSet.has(tokenNameOf(n)),
    })));
  };

  const selectAll = useCallback(() => {
    setNodes(nds => nds.map(n => ({ ...n, selected: isTokenNode(n) })));
  }, [setNodes]);

  const deselectAll = useCallback(() => {
    setNodes(nds => nds.map(n => ({ ...n, selected: false })));
  }, [setNodes]);

  // ── Converters (VAR-166) ─────────────────────────────────────────────────────

  const handleConverterPause = useCallback((id: string, paused: boolean) => {
    vscode?.postMessage({ type: 'pauseConverter', id, paused });
    setUndoStack(s => [...s, { kind: 'converter', id, change: paused ? 'pause' : 'resume' }]);
    setRedoStack([]);
  }, []);

  const handleConverterUntrack = useCallback((id: string) => {
    const view = graphRef.current.converters?.find(c => c.id === id);
    vscode?.postMessage({ type: 'untrackConverter', id });
    setUndoStack(s => [...s, { kind: 'converter', id, change: 'untrack' }]);
    setRedoStack([]);
    showToast({ severity: 'info', message: converterToast.untracked(view?.detail ?? CONVERTER_LABEL), duration: 5000 });
  }, [showToast]);

  /** The converter that writes this set now, if any (never the one named in `except`). */
  const writerOf = useCallback((setId: string, except?: string): DisplacedOutput | undefined => {
    const card = graphRef.current.collections.find(c => c.id === setId);
    const view = graphRef.current.converters?.find(v => v.targetId === setId && v.id !== except);
    return card && view ? { id: view.id, ref: refOfCard(card) } : undefined;
  }, []);

  /**
   * A new Set Reversal from the "+" menu: empty, or already joined to the sets
   * given. An empty one waits for sets to be dragged onto its connectors.
   */
  const handleCreateConverter = useCallback((sourceId?: string, targetId?: string) => {
    const cards = graphRef.current.collections;
    const src = sourceId ? cards.find(c => c.id === sourceId) : undefined;
    const dst = targetId ? cards.find(c => c.id === targetId) : undefined;
    if ((sourceId && !src) || (targetId && !dst)) { return; }
    if (src && dst && src.prefix === dst.prefix && (src.scope ?? src.theme ?? '') === (dst.scope ?? dst.theme ?? '')) {
      showToast({ severity: 'warning', message: converterToast.sameSet, duration: 4000 });
      return;
    }
    const id = newConverterId((graphRef.current.converters ?? []).map(v => v.id));
    const displaced = dst ? writerOf(dst.id) : undefined;
    vscode?.postMessage({
      type: 'createConverter', id,
      ...(src ? { source: refOfCard(src) } : {}),
      ...(dst ? { target: refOfCard(dst) } : {}),
    });
    setUndoStack(s => [...s, { kind: 'converter', id, change: 'create', ...(displaced ? { displaced } : {}) }]);
    setRedoStack([]);
    showToast({
      severity: 'info', duration: 6000,
      message: dst ? (displaced ? converterToast.tookOutput(dst.label) : converterToast.created(dst.label)) : converterToast.createdEmpty,
    });
  }, [showToast, writerOf]);

  /**
   * A seed token dropped on a set's input with ⌥ held (VAR-33): the set is
   * regenerated from that colour. A set that kept its settings is regenerated
   * with them at once; one that did not opens the modal on a best guess at them,
   * and nothing is written until Regenerate is pressed there.
   */
  const handleSeedSet = useCallback((seedName: string, setId: string) => {
    const g     = graphRef.current;
    const card  = g.collections.find(c => c.id === setId);
    const seed  = tokenMapRef.current.get(seedName);
    if (!card || !seed) { return; }
    if (seed.type !== 'color') { showToast({ severity: 'warning', message: generatorToast.notColour, duration: 4000 }); return; }
    if (card.type !== 'color') { showToast({ severity: 'warning', message: generatorToast.setNotColour, duration: 4000 }); return; }
    if (card.tokens.some(t => t.name === seedName)) { showToast({ severity: 'warning', message: generatorToast.seedInSet, duration: 4000 }); return; }
    // A seed that takes its colour from the set would be changed by every run, and start the next.
    if (seedReadsSet(seedName, card, g)) { showToast({ severity: 'warning', message: generatorToast.seedReadsSet, duration: 5000 }); return; }
    const colour = toHex(seedColourFor(seedName, card, g) ?? '');
    const target = rampTargetOf(card, tokenMapRef.current);
    if (!colour || !target) { showToast({ severity: 'warning', message: generatorToast.notColour, duration: 4000 }); return; }

    const label = seedName.replace(/^--/, '');
    const saved = generatorOf(g.converters, card.id);
    if (saved?.params) {
      const id = newConverterId((g.converters ?? []).map(v => v.id));
      const params = withSetSteps(saved.params, target.tokens);
      postRegenerate(card.prefix, buildRamp(colour, params), { id, target: refOfCard(card), seed: seedName, params, takeOver: true, seedSync: seedHexOf(colour) });
      showToast({ severity: 'info', message: rampToast.regenerated(card.label, label), duration: 5000 });
      return;
    }
    setRampSeed({ cardId: card.id, token: seedName, colour, params: inferRampParams(target.tokens, colour) });
    setRampTarget(target);
    setRampModalOpen(true);
    showToast({ severity: 'info', message: rampToast.needsSettings(card.label, label), duration: 6000 });
  }, [showToast]);

  /**
   * A set's diamond dropped on a converter's connector: that set is what the
   * converter reads (its left connector) or writes (its right one). Anything
   * attached there is replaced, and an output another converter wrote is taken
   * from it, as a new link replaces an old one in Blender.
   */
  const handleAttachConverterEnd = useCallback((converterIdOf: string, end: 'source' | 'target', setId: string) => {
    const cards = graphRef.current.collections;
    const view  = graphRef.current.converters?.find(v => v.id === converterIdOf);
    const card  = cards.find(c => c.id === setId);
    if (!view || !card) { return; }
    const current = end === 'source' ? view.sourceId : view.targetId;
    const other   = end === 'source' ? view.targetId : view.sourceId;
    if (current === card.id) { return; }
    if (other === card.id) {
      showToast({ severity: 'warning', message: converterToast.sameSet, duration: 4000 });
      return;
    }
    const was = current ? cards.find(c => c.id === current) : undefined;
    const displaced = end === 'target' ? writerOf(card.id, view.id) : undefined;
    postConverterEnd(view.id, end, refOfCard(card));
    setUndoStack(s => [...s, {
      kind: 'converterEnd', id: view.id, end,
      from: was ? refOfCard(was) : null, to: refOfCard(card), ...(displaced ? { displaced } : {}),
    }]);
    setRedoStack([]);
    showToast({
      severity: 'info', duration: 5000,
      message: displaced ? converterToast.tookOutput(card.label)
        : end === 'source' ? converterToast.reads(card.label) : converterToast.writes(card.label),
    });
  }, [showToast, writerOf]);

  /**
   * A line drawn from one set's diamond to another's: the first feeds the second
   * member by member, in order. Unequal sets are matched as far as the shorter
   * one goes, so 5 into 10 feeds the first 5, and 10 into 5 reads the first 5.
   */
  const handleConnectSets = useCallback((sourceId: string, targetId: string) => {
    const src = graphRef.current.collections.find(c => c.id === sourceId);
    const dst = graphRef.current.collections.find(c => c.id === targetId);
    if (!src || !dst || src.id === dst.id) { return; }
    if (!canLinkTypes(src.type, dst.type)) {
      showToast({ severity: 'warning', message: setLinkToast.type(src.type, dst.type), duration: 4000 });
      return;
    }
    // Primitives take no references — their members have no entry connector.
    if (dst.level === 0) {
      showToast({ severity: 'warning', message: setLinkToast.primitive, duration: 4000 });
      return;
    }
    const pairs = pairSetMembers(src.tokens, dst.tokens);
    if (pairs.length === 0) {
      showToast({ severity: 'warning', message: setLinkToast.empty, duration: 4000 });
      return;
    }
    for (const { from, to } of pairs) { handleFieldChange(to.name, 'value', `var(${from.name})`); }
    const uneven = src.tokens.length !== dst.tokens.length;
    showToast({
      severity: 'info', duration: 5000,
      message: setLinkToast.linked(pairs.length, src.label, dst.label)
        + (uneven ? ` ${setLinkToast.partial(pairs.length, src.label, dst.label, src.tokens.length, dst.tokens.length)}` : ''),
    });
  }, [showToast, handleFieldChange]);

  const handleDeleteEdge = useCallback((edgeId: string, source: string, target: string) => {
    const edge = edgesRef.current.find(e => e.id === edgeId);
    // VAR-166: severing either edge of a converter stops tracking it.
    if (edge?.data?.converterId) { handleConverterUntrack(edge.data.converterId); return; }
    setEdges(eds => eds.filter(e => e.id !== edgeId));
    const targetNode = nodesRef.current.find(n => n.id === target);
    if (!targetNode) return;

    // VAR-160: cutting the edge into a composite parameter unbinds that one
    // parameter — it takes the value the reference resolved to, so the shadow
    // looks the same and nothing else in the file changes.
    const role = compositePartRole(targetNode, edge?.targetHandle);
    if (role) {
      const token = tokenMapRef.current.get((targetNode.data as TokenNodeData).name);
      const model = token ? compositeOf(token) : null;
      if (token && model) {
        applyCompositeEdit(token.name, role, resolveLiteral(source, tokenMapRef.current) ?? model.fallback(role));
      }
      return;
    }

    vscode?.postMessage({
      type:      'clearRef',
      tokenFile: targetNode.data.file,
      tokenName: target,
      ref:       source,
    });
  }, [setEdges, applyCompositeEdit, handleConverterUntrack]);

  /**
   * Ask the extension for a new token in the column at `level` (the column's rank).
   *
   * The extension thinks in structural depth, so a column mapped as a role is
   * asked for a token of that role's depth. A column that is not where that
   * role's tokens go by default — a second column of the same role, or one
   * with no role — has the new token pinned to it, so it lands where "+" was
   * pressed and not in the first column of its role (VAR-167).
   */
  const requestToken = useCallback((level: number, extra: Record<string, unknown> = {}) => {
    const cols  = columnsRef.current;
    const tier  = tiersOf(cols)[level];
    const role  = tier ? effectiveRole(tier) : undefined;
    const depth = role ? ROLE_DEPTH[role] : level;
    const home  = role ? tiersOf(cols).findIndex(c => effectiveRole(c) === role) : -1;
    const payload = {
      type: 'createSingleToken', level: depth,
      ...(home !== level ? { pinLevel: level } : {}),
      targetPath: tier?.targetPath,
      ...extra,
    };
    // A shadow or a font is made of parameters, not one value, so there is no
    // single name-then-value to ask for: those are still created at once.
    if (extra.kind === 'shadow' || extra.kind === 'font') {
      vscode?.postMessage(payload);
      return;
    }
    // A CSS function (VAR-219) is made in its modal, which asks for the function and its arguments.
    if (extra.kind === 'cssFunction') {
      const rest: Record<string, unknown> = { ...payload };
      delete rest.kind;           // the modal supplies the name and the value, so the host needs no starting value
      setCssFunctionFor(rest);
      return;
    }
    // A colour modifier is made in its modal, from the colour it was dragged from when there is one.
    if (extra.kind === 'colorModifier') {
      const rest: Record<string, unknown> = { ...payload };
      delete rest.kind;
      delete rest.sourceRef;      // the modal writes the reference into the value
      const ref = extra.sourceRef as string | undefined;
      setColorModifierFor({ payload: rest, ...(ref ? { source: `var(${ref})` } : {}) });
      return;
    }

    // Everything else is drafted on its card first, and written once it has a name and a value.
    const value = extra.kind === 'string'
      ? '"Text"'
      : resolveNewTokenValue(graphRef.current, depth, extra.sourceRef as string | undefined);
    const g = graphRef.current;
    const file = pickColumnTargetFile(g.tokens, depth, tier?.targetPath, g.fileOrder ?? g.files)
      ?? mostUsedFile(g.tokens) ?? g.files[0] ?? '';
    setNewTokenDraft({ payload, level, name: '', value, stage: 'name', file, attempt: 0 });
    setPendingFocusEdit(false);
    setPendingFocusToken(DRAFT_NODE_ID);
  }, []);

  // The draft's fields, in order: Enter on the name moves on to the value, then to the file,
  // and Enter on the file writes the token. Nothing is sent before that.
  const handleDraftField = useCallback((field: 'name' | 'value', raw: string) => {
    const draft = newTokenDraftRef.current;
    if (!draft) { return; }
    if (field === 'name') {
      const name = `--${raw.replace(/^--/, '').trim().replace(/\s+/g, '-')}`;
      if (name === '--') { return; }
      if (tokenMapRef.current.has(name)) {
        showToast({ severity: 'warning', message: newTokenCopy.nameTaken(name), duration: 4000 });
        setNewTokenDraft({ ...draft, name, attempt: draft.attempt + 1 });
        return;
      }
      setNewTokenDraft({ ...draft, name, stage: draft.bridge ? 'file' : 'value' });
      return;
    }
    const value = raw.trim();
    if (!value || draft.stage !== 'value') { return; }
    setNewTokenDraft({ ...draft, value, stage: 'file' });
  }, [showToast]);

  const handleDraftFile = useCallback((raw: string) => {
    const draft = newTokenDraftRef.current;
    if (!draft || draft.stage !== 'file') { return; }
    const file = raw.trim();
    if (!graphRef.current.files.includes(file)) {
      showToast({ severity: 'warning', message: fileCopy.unknown(file || '(none)'), duration: 4000 });
      setNewTokenDraft({ ...draft, attempt: draft.attempt + 1 });
      return;
    }
    if (draft.bridge) {
      vscode?.postMessage({ ...draft.payload, name: draft.name, file, source: draft.bridge.source, target: draft.bridge.target });
    } else {
      vscode?.postMessage({ ...draft.payload, name: draft.name, value: draft.value, file });
    }
    newTokenDraftRef.current = null;   // a blur right behind Enter must not send it twice
    setNewTokenDraft(null);
  }, [showToast]);

  const handleDraftCancel = useCallback(() => { setNewTokenDraft(null); }, []);

  // The green button on a connector: a token to sit between its two ends. It is drafted on a
  // card first, like any new token — a name, then the file (the target's, to start with) — and
  // links to the source while the target is re-pointed at it.
  const handleBridgeEdge = useCallback((edgeId: string, source: string, target: string) => {
    const edge = edgesRef.current.find(e => e.id === edgeId);
    const targetName = edge?.targetHandle?.startsWith('--') ? edge.targetHandle : target;
    const from = tokenMapRef.current.get(source);
    const to   = tokenMapRef.current.get(targetName);
    const targetNode = nodesRef.current.find(n => n.id === target);
    const sourceNode = nodesRef.current.find(n => n.id === edge?.source);
    if (!edge || !from || !to || !targetNode || !sourceNode) {
      showToast({ severity: 'warning', message: bridgeCopy.unsupported, duration: 4000 });
      return;
    }
    if (compositePartRole(targetNode, edge.targetHandle)) {
      showToast({ severity: 'warning', message: bridgeCopy.composite, duration: 4000 });
      return;
    }
    // Drawn in the column after the source's, unless the target's is nearer.
    const level = Math.min((sourceNode.data as TokenNodeData).level + 1, (targetNode.data as TokenNodeData).level);
    setNewTokenDraft({
      payload: { type: 'createBridgeToken', pinLevel: level },
      level, name: '', value: `var(${from.name})`, stage: 'name', file: to.file, attempt: 0,
      bridge: { source: from.name, target: to.name },
    });
    setPendingFocusEdit(false);
    setPendingFocusToken(DRAFT_NODE_ID);
  }, [showToast]);

  // TOK-6: the [+] buttons open the create-new dropdown at the cursor.
  const handleNewToken = useCallback((level: number, e: React.MouseEvent) => {
    e.preventDefault();
    setNewTokenMenu({ x: e.clientX, y: e.clientY, level });
  }, []);

  // Sync nodes/edges — unified column layout (tokens + collections share one ordered list per level)
  useEffect(() => {
    // Preserve selection across rebuilds (TOK-51: theme change, graph reload, etc.)
    const prevSelectedIds = new Set(nodesRef.current.filter(n => n.selected).map(n => n.id));
    const prevIsMulti     = prevSelectedIds.size > 1;

    // ── Step 1: sync column order per level ────────────────────────────────────
    // Explicit columns are file groups: each file's cards together, files in load order.
    const fileRank = new Map((graph.fileOrder ?? graph.files).map((f, i) => [f, i] as const));
    const filePlacement: FilePlacement = {
      keyOf:      id => fileKeyOfCard(id, collectionMap, tokenMap),
      rankOf:     key => (key === MULTIPLE_FILES ? 1_000_000 : fileRank.get(key) ?? 100_000),
      positionOf: id => positionOfCard(id, collectionMap, tokenMap),
    };
    for (let level = 0; level <= maxLevel; level++) {
      const levelIndividuals = filteredIndividualTokens.filter(t => t.level === level);
      const levelCollIds     = filteredCollections.filter(c => c.level === level).map(c => c.id);
      // Each arrangement the user makes has its own memory: the Workbench order is
      // kept on the column (and saved with it), the Explicit order is the last
      // drag that was written to the files. Alphanumeric and Category keep none.
      // A column nobody has dragged has no Explicit memory at all (VAR-191): it
      // is derived from the files each time, so reordering the files reorders it.
      const mode   = sortModeOf(level);
      const stored = mode === 'workbench' ? tiersOf(columnsRef.current)[level]?.workbenchOrder ?? []
        : mode === 'explicit'             ? explicitOrderRef.current.get(level) ?? []
        : [];
      const order = buildColumnOrder(levelIndividuals, levelCollIds, stored, mode, mode === 'explicit' ? filePlacement : undefined, manualPins);
      columnOrderRef.current.set(level, order);
      if (mode === 'explicit' && stored.length > 0) { explicitOrderRef.current.set(level, order); }
    }

    // ── Step 2: derive Y positions for every node in one pass ─────────────────
    // Ghosting is read from the ref so rebuilds keep the current ghost state
    // without adding selection to this effect's deps.
    const { ghostIds, hiddenIds } = ghostsRef.current;
    const yPositions = layoutColumns(hiddenIds);
    // The file groups this laid out: a panel behind each file's cards, and the cards a
    // folded group hides (they leave the canvas, their lines go to the group).
    const groupLayer = buildGroupLayer();
    const foldedMap  = groupLayer.folded;

    // ── Step 3: build individual token nodes ───────────────────────────────────
    // When hideNonActiveFile=true, non-active-file tokens are already absent from
    // filteredIndividualTokens, so `dimmed` is only ever true in the legacy dim mode.
    const individualNodes: Node<TokenNodeData>[] = filteredIndividualTokens.flatMap(t => {
      const pinned = pinnedRef.current.has(t.name);
      const dimmed = !pinned && ((activeFiles && activeFiles.size > 0 && !activeFiles.has(t.file)) || (ghostIds?.has(t.name) ?? false));

      // A token with more than one variant: one card, its variants as members (ModeSetNode).
      if (t.modeSet) {
        const ownHandle = t.modeSet.ownHandleId;
        const data: ModeSetNodeData = {
          ...t,
          memberColors:  t.modeSet.members.map(m => resolveEntryColor(m.token, tokenMap)),
          expanded:      expandedCollections.has(t.name),
          onToggle:      handleToggleCollection,
          cardWidth:     cardWidthOf(t.level),
          isPinned:      manualPins.has(t.name),
          editingLocked: modifierActiveRef.current || (prevIsMulti && prevSelectedIds.has(t.name)),
          onRename:      newName => handleFieldChange(t.name, 'name', newName),
          // The variant the row stands for is the token's own declaration (under a filter,
          // the one it picked); another variant is written to its own declaration.
          onMemberValue: (m, value) => (m.handleId === ownHandle
            ? handleFieldChange(t.name, 'value', value)
            : handleFieldChange(t.name, 'value', value, { selector: m.token.selector ?? '', theme: m.token.theme, oldValue: m.token.rawValue })),
        };
        return [{
          id:       t.name,
          type:     'modeSetNode',
          position: { x: colX[t.level] ?? t.level * COL_WIDTH, y: yPositions.get(t.name) ?? 0 },
          selected: prevSelectedIds.has(t.name),
          hidden:   (hiddenIds?.has(t.name) ?? false) || foldedMap.has(t.name),
          style: {
            ...(dimmed ? { opacity: 0.25, ...(ghostsClickableRef.current ? {} : { pointerEvents: 'none' as const }) } : {}),
            transition: 'transform 0.2s ease-out',
          },
          data,
        } as unknown as Node<TokenNodeData>];
      }

      // A composite (shadow VAR-160, font VAR-159) is drawn per parameter. The
      // node still carries the token's own fields (file, level, type…) so
      // selection, the context menu and the preview panel treat it like any
      // other token.
      const model = compositeOf(t);
      if (model) {
        const partSuggestions: Record<string, typeof suggestionIndex.color> = {};
        for (const part of model.parts) {
          const kind = model.suggestKind(part.role);
          if (kind) { partSuggestions[part.role] = suggestionIndex[kind]; }
        }
        const data: CompositeNodeData & TokenEntry & { editingLocked: boolean } = {
          ...t,
          parts:          model.parts,
          dtcgType:       model.dtcgType,
          expanded:       !collapsedComposites.has(t.name),
          cardWidth:      cardWidthOf(t.level),
          isDirty:        dirtyTokens.has(t.name),
          editingLocked:  modifierActiveRef.current || (prevIsMulti && prevSelectedIds.has(t.name)),
          partSuggestions,
          onToggleExpand: () => handleToggleComposite(t.name),
          onPartChange:   (role: string, value: string) => applyCompositeEdit(t.name, role, value),
          // A colour modifier's swatch: the colour it starts from, and the one it gives.
          ...(model.dtcgType === 'colorModifier' ? { modifierSwatch: {
            before: modifierSource(model.parts),
            after:  resolveEntryColor(t, tokenMap),
          } } : {}),
        };
        return [{
          id:       t.name,
          type:     'compositeNode',
          position: { x: colX[t.level] ?? t.level * COL_WIDTH, y: yPositions.get(t.name) ?? 0 },
          selected: prevSelectedIds.has(t.name),
          hidden:   (hiddenIds?.has(t.name) ?? false) || foldedMap.has(t.name),
          style: {
            ...(dimmed ? { opacity: 0.25, ...(ghostsClickableRef.current ? {} : { pointerEvents: 'none' as const }) } : {}),
            transition: 'transform 0.2s ease-out',
          },
          data,
        } as unknown as Node<TokenNodeData>];
      }

      // Chips say which variant a card shows: always while a variant is picked, and
      // otherwise only on a token that has more than one to tell apart.
      const showChips = activeVariantIds.size > 0 || (t.variants?.length ?? 0) > 0;
      // A card kept for its base value says so, not which theme that base is.
      const chipsOf = (d: TokenEntry) => (!showChips ? undefined
        : d.inheritedIn ? [variantChip.inherited]
        : variantChipsOf(d, variants, graph.defaultTheme));
      const baseChips = chipsOf(t);
      const baseY = yPositions.get(t.name) ?? 0;
      const baseX = colX[t.level] ?? t.level * COL_WIDTH;
      const hiddenHere = (hiddenIds?.has(t.name) ?? false) || foldedMap.has(t.name);
      const cardStyle = {
        ...(dimmed ? { opacity: 0.25, ...(ghostsClickableRef.current ? {} : { pointerEvents: 'none' as const }) } : {}),
        transition: 'transform 0.2s ease-out',
      };

      // The token's other variants, drawn one row each under its own card. They are
      // selected, edited and acted on like any card, and they follow the token's card
      // when it moves. A value typed on one is written to that variant's declaration.
      // They are not dragged in their own right: a variant has no place in the order.
      const variantNodes: Node<TokenNodeData>[] = (t.variants ?? []).map((v, i) => {
        const id = variantCardId(t.name, v.variantKey!);
        return {
          id,
          type:       'tokenNode',
          position:   { x: baseX, y: baseY + (i + 1) * ROW_HEIGHT },
          selected:   prevSelectedIds.has(id),
          draggable:  false,
          deletable:  false,
          hidden:     hiddenHere,
          style:      cardStyle,
          data: {
            ...v,
            sampleColor:   resolveEntryColor(v, tokenMap),
            isDirty:       dirtyTokens.has(t.name),
            cardWidth:     cardWidthOf(t.level),
            editingLocked: modifierActiveRef.current || (prevIsMulti && prevSelectedIds.has(id)),
            isVariant:     true,
            variantOf:     t.name,
            variantIndex:  i,
            variantChips:  chipsOf(v),
            valueSuggestions: (() => { const k = suggestKindForToken(v); return k ? suggestionIndex[k] : undefined; })(),
            onFieldChange: (field: 'name' | 'value', newValue: string) => {
              if (field === 'name') { handleFieldChange(t.name, 'name', newValue); return; }
              if (v.dtcgType === 'fontWeight') {
                const checked = checkFontWeight(newValue);
                if (!checked.ok) { showToast({ severity: 'warning', message: checked.reason, duration: 5000 }); return; }
                newValue = checked.value;
              }
              handleFieldChange(t.name, 'value', newValue, { selector: v.selector ?? '', theme: v.theme, oldValue: v.rawValue });
            },
          },
        };
      });

      return [{
        id:       t.name,
        type:     'tokenNode',
        position: { x: baseX, y: baseY },
        selected: prevSelectedIds.has(t.name),
        hidden:   hiddenHere,
        style:    cardStyle,
        data: {
          ...t,
          sampleColor:   resolveColor(t.name, tokenMap),
          isDirty:       dirtyTokens.has(t.name),
          isPinned:      manualPins.has(t.name),
          cardWidth:     cardWidthOf(t.level),
          editingLocked: modifierActiveRef.current || (prevIsMulti && prevSelectedIds.has(t.name)),
          ...(baseChips ? { variantChips: baseChips } : {}),
          // Just-created token: auto-open its name field instead of a toast.
          // Cleared by the pan effect once handled, so this fires once.
          autoFocusName: t.name === pendingFocusToken && pendingFocusEdit,
          valueSuggestions: (() => { const k = suggestKindForToken(t); return k ? suggestionIndex[k] : undefined; })(),
          // Double-clicking the swatch opens the same modal as the menu's "Edit colour…".
          ...(canEditColour(t) ? { onEditColour: () => setColourEditTarget({ name: t.name, value: t.rawValue }) } : {}),
          onFieldChange: (field: 'name' | 'value', newValue: string) => {
            // VAR-159: a weight is 1–1000 or a name; DTCG-only names are
            // written as their number, relative keywords are refused.
            if (field === 'value' && t.dtcgType === 'fontWeight') {
              const checked = checkFontWeight(newValue);
              if (!checked.ok) { showToast({ severity: 'warning', message: checked.reason, duration: 5000 }); return; }
              newValue = checked.value;
            }
            handleFieldChange(t.name, field, newValue);
          },
        },
      }, ...variantNodes];
    });

    // A set a converter writes says so under its name (VAR-166).
    const convViews = new Map((graph.converters ?? []).map(v => [v.id, v]));
    const reversedFrom = new Map<string, string>();
    for (const d of drawnConverters) {
      const view = convViews.get(d.id);
      if (view?.detail && d.targetId) { reversedFrom.set(d.targetId, writtenByCaption(view)); }
    }
    for (const d of drawnGenerators) {
      const view = convViews.get(d.id);
      if (view?.detail) { reversedFrom.set(d.targetId, writtenByCaption(view)); }
    }

    // ── Step 4: build collection nodes ─────────────────────────────────────────
    const collNodes: Node<CollectionNodeData>[] = filteredCollections.map(c => {
      const dimmed = !pinnedRef.current.has(c.id)
        && ((activeFiles && activeFiles.size > 0 && !activeFiles.has(c.file)) || (ghostIds?.has(c.id) ?? false));
      return {
        id:       c.id,
        type:     'collectionNode',
        position: { x: colX[c.level] ?? c.level * COL_WIDTH, y: yPositions.get(c.id) ?? 0 },
        selected: prevSelectedIds.has(c.id),
        hidden:   (hiddenIds?.has(c.id) ?? false) || foldedMap.has(c.id),
        style: {
          ...(dimmed ? { opacity: 0.25, ...(ghostsClickableRef.current ? {} : { pointerEvents: 'none' as const }) } : {}),
          transition: 'transform 0.2s ease-out',
        },
        data: {
          ...c,
          expanded:       expandedCollections.has(c.id),
          isPinned:       manualPins.has(c.id),
          resolvedColors: c.tokens.map(t => resolveEntryColor(t, tokenMap)),
          onToggle:       handleToggleCollection,
          cardWidth:      cardWidthOf(c.level),
          ...(reversedFrom.has(c.id) ? { sourceLabel: reversedFrom.get(c.id) } : {}),
          // SPIKE01: array rename — writes every member decl + var() ref.
          // Only prefix-based arrays are renameable; manually curated groups
          // (arbitrary ids) keep their label local.
          // A rename hits every scope's declarations at once, so it is offered
          // on the base card only — renaming "the dark card" is not a thing
          // the files can express (VAR-168). Keyed on `prefix`, not `id`,
          // which now carries the scope suffix.
          onRename: c.prefix.startsWith('--') && !c.theme
            ? (_id: string, newLabel: string) =>
                vscode?.postMessage({ type: 'renameArray', prefix: c.prefix, newPrefix: `--${newLabel}` })
            : undefined,
          // Member edits inside the expanded array go through the exact same
          // pipeline as single-token edits (undo, dirty, var() propagation).
          onFieldChange:  handleFieldChange,
        },
      };
    });

    // ── Step 5: converter nodes (VAR-166) — in the converter column ───────────
    const views = convViews;
    // A converter sits level with the set it writes, else the one it reads,
    // else at the top of its column, and is stacked clear of the others.
    const anchorOf = (d: DrawnConverter) => d.targetId ?? d.sourceId;
    const convY = stackConverters(
      drawnConverters
        .filter(d => !(anchorOf(d) && hiddenIds?.has(anchorOf(d)!)))
        .map(d => ({ id: converterNodeId(d.id), y: (anchorOf(d) ? yPositions.get(anchorOf(d)!) : undefined) ?? 0 })),
      ROW_HEIGHT,
    );
    const convNodes = drawnConverters.flatMap(d => {
      const view = views.get(d.id);
      const anchor = anchorOf(d) ? collectionMap.get(anchorOf(d)!) : undefined;
      if (!view || !converterBox) { return []; }
      const status = converterStatusLine(view);
      const dimmed = !!anchor && ((activeFiles && activeFiles.size > 0 && !activeFiles.has(anchor.file)) || (ghostIds?.has(anchor.id) ?? false));
      const id = converterNodeId(d.id);
      return [{
        id,
        type:      'converterNode',
        position:  { x: converterBox.x, y: convY.get(id) ?? (anchor ? yPositions.get(anchor.id) : undefined) ?? 0 },
        draggable: false,
        deletable: false,
        selected:  prevSelectedIds.has(id),
        hidden:    anchor ? (hiddenIds?.has(anchor.id) ?? false) : false,
        style: {
          ...(dimmed ? { opacity: 0.25, ...(ghostsClickableRef.current ? {} : { pointerEvents: 'none' as const }) } : {}),
          transition: 'transform 0.2s ease-out',
        },
        data: {
          label:       CONVERTER_LABEL,
          detail:      view.detail,
          converterId: d.id,
          ...(d.targetId ? { targetId: d.targetId } : {}),
          cardWidth:   converterBox.width,
          ...(status ? { status } : {}),
        },
      }];
    });

    // A token being created sits at the foot of its column. It is no part of the
    // graph, so it is added here rather than derived from it.
    const draftNodes: Node<TokenNodeData>[] = newTokenDraft ? [{
      id:         newTokenDraft.attempt ? `${DRAFT_NODE_ID}-${newTokenDraft.attempt}` : DRAFT_NODE_ID,
      type:       'tokenNode',
      position:   {
        x: colX[newTokenDraft.level] ?? newTokenDraft.level * COL_WIDTH,
        y: newCardTop(newTokenDraft.level, filteredIndividualTokens, filteredCollections, hiddenIds,
          { collectionMap, expandedCollections, tokenMap, collapsedComposites }),
      },
      draggable:  false,
      selectable: false,
      deletable:  false,
      data: {
        name:           newTokenDraft.name,
        rawValue:       newTokenDraft.value,
        refs:           [],
        file:           '',
        level:          newTokenDraft.level,
        cardWidth:      cardWidthOf(newTokenDraft.level),
        isDraft:        true,
        autoFocusName:  newTokenDraft.stage === 'name',
        autoFocusValue: newTokenDraft.stage === 'value',
        onFieldChange:  handleDraftField,
        ...(newTokenDraft.bridge ? { refs: [newTokenDraft.bridge.source] } : {}),
        ...(newTokenDraft.stage === 'file'
          ? { fileField: { value: newTokenDraft.file, files: graph.files, onCommit: handleDraftFile } }
          : {}),
        onCancelDraft:  handleDraftCancel,
      },
    }] : [];

    // VAR-172: the @import chains, between the file groups of Explicit columns. Worked out
    // whether shown or not, so the toolbar knows if there is anything to show.
    const chainGroups: ChainGroup[] = groupLayer.nodes.flatMap(n => {
      const data = n.data as FileGroupNodeData;
      return data.multiple ? [] : [{ id: n.id, level: Number(n.id.split(':')[1]), file: data.title }];
    });
    const chainEdges = importChainEdges(drawnImports(graph.imports ?? [], new Set(chainGroups.map(g => g.file))), chainGroups);
    setImportChainsAvailable(chainEdges.length > 0);
    // The groups the lines join take the lines' colour on their outline.
    const chained = new Set(showImportChains ? chainEdges.flatMap(e => [e.source, e.target]) : []);
    chainedGroupsRef.current = chained;
    groupLayer.nodes = groupLayer.nodes.map(n => withChained(n, chained.has(n.id)));

    // While the chains are on the canvas, the lines between tokens step back to let them read.
    const muteTokenLines = showImportChains && chainEdges.length > 0;

    // Cards sit above every line; a file group's panel (its own z, below the lines) is left as it is.
    setNodes([
      ...(groupLayer.nodes as unknown as Node<TokenNodeData>[]),
      ...aboveLines(individualNodes),
      ...aboveLines(collNodes        as unknown as Node<TokenNodeData>[]),
      ...aboveLines(convNodes        as unknown as Node<TokenNodeData>[]),
      ...aboveLines(draftNodes),
    ]);
    setEdges([
      ...buildEdges(filteredIndividualTokens, filteredCollections, tokenToCollectionId, handleDeleteEdge, collapsedComposites, drawnConverters, expandedCollections, drawnGenerators, foldedMap, graph.defaultTheme)
        .map(e => (e.data?.converterId || e.data?.abridged ? e : { ...e, data: { ...e.data!, onBridge: handleBridgeEdge } }))
        .map(e => (muteTokenLines ? { ...e, data: { ...e.data!, muted: true } } : e)),
      ...(showImportChains ? (chainEdges as unknown as Edge<EdgeData>[]) : []),
    ]);
  }, [
    drawnConverters, drawnGenerators, converterBox, graph.converters, graph.defaultTheme,
    filteredIndividualTokens, filteredCollections, tokenToCollectionId,
    tokenMap, handleFieldChange, handleDeleteEdge, handleBridgeEdge,
    collectionMap, sortModeOf, expandedCollections, handleToggleCollection,
    activeFiles, dirtyTokens, maxLevel, colX, cardWidthOf, pendingFocusToken, pendingFocusEdit, manualPins,
    collapsedComposites, handleToggleComposite, applyCompositeEdit, suggestionIndex, showToast,
    newTokenDraft, handleDraftField, handleDraftFile, handleDraftCancel, graph.files,
    collapsedGroups, autoOpenSig, pathDisplay, buildGroupLayer, graph.imports, showImportChains,
  ]);

  // A reference followed from the preview panel: pan to the card that holds the
  // token — its own, or the set's when it is a member — at the zoom the user has.
  const handleFocusToken = useCallback((name: string) => {
    const rf = rfInstanceRef.current;
    const live = nodesRef.current.filter(n => !n.hidden);
    const set  = filteredCollections.find(c => c.tokens.some(t => t.name === name));
    const node = live.find(n => n.id === name) ?? (set ? live.find(n => n.id === set.id) : undefined);
    if (!rf || !node) { showToast({ severity: 'info', message: referenceLink.notShown(name), duration: 4000 }); return; }
    const level = (node.data as { level?: number }).level ?? 0;
    const w = node.measured?.width  ?? cardWidthOf(level);
    const h = node.measured?.height ?? 52;
    rf.setCenter(node.position.x + w / 2, node.position.y + h / 2, { zoom: rf.getZoom(), duration: 400 });
  }, [filteredCollections, cardWidthOf, showToast]);

  // Pan to a just-created token once its node exists, then clear the flag —
  // the node's own auto-edit (VarCanvasNode/EditableField) reacts to the
  // 'autoFocusName' data set above and opens the name field independently.
  useEffect(() => {
    if (!pendingFocusToken) return;
    const node = nodes.find(n => n.id === pendingFocusToken);
    if (!node) return; // graph update hasn't landed yet — retry on the next 'nodes' change
    const level = (node.data as TokenNodeData).level ?? 0;
    const cx = node.position.x + cardWidthOf(level) / 2;
    const cy = node.position.y + 26; // ~half the card's min-height (52px)
    rfInstanceRef.current?.setCenter(cx, cy, { zoom: 1, duration: 400 });
    setPendingFocusToken(null);
  }, [pendingFocusToken, nodes, cardWidthOf]);

  // ── E1.5 Drag-to-reconnect ─────────────────────────────────────────────────

  const onConnect = useCallback((connection: Connection) => {
    const sourceNode = nodesRef.current.find(n => n.id === connection.source);
    const targetNode = nodesRef.current.find(n => n.id === connection.target);
    if (!targetNode) return;

    // A set's own connector is not a token. Joining two of them links the sets'
    // members in order; anything else on a set connector or a converter has no
    // meaning, and must not fall through to a value write. (Converters are made
    // from the "+" menu, not by dragging.)
    const fromSetConnector = sourceNode?.type === 'collectionNode' && connection.sourceHandle === 'source';
    const toSetConnector   = targetNode.type === 'collectionNode' && connection.targetHandle === 'target';
    if (fromSetConnector && toSetConnector) { handleConnectSets(sourceNode!.id, targetNode.id); return; }
    // A set dropped on a converter's connector attaches that end of the converter.
    const convOf = (n: typeof targetNode | undefined) => (n?.type === 'converterNode' ? (n.data as { converterId?: string }).converterId : undefined);
    if (fromSetConnector && connection.targetHandle === 'target' && convOf(targetNode)) {
      handleAttachConverterEnd(convOf(targetNode)!, 'source', sourceNode!.id);
      return;
    }
    if (toSetConnector && connection.sourceHandle === 'source' && convOf(sourceNode)) {
      handleAttachConverterEnd(convOf(sourceNode)!, 'target', targetNode.id);
      return;
    }
    // VAR-33: a token's connector onto a set's input, with ⌥ held, generates the
    // set from that colour. Without ⌥ a token only ever sets one member (dropped
    // on that member's own connector), so a drop on the set says how to generate.
    if (toSetConnector && sourceNode && sourceNode.type !== 'converterNode' && !fromSetConnector) {
      const seedName = sourceNode.type === 'collectionNode' ? connection.sourceHandle : connection.source;
      if (!seedName) { return; }
      if (altHeldRef.current) { handleSeedSet(seedName, targetNode.id); }
      else { showToast({ severity: 'info', message: rampToast.holdAlt, duration: 5000 }); }
      return;
    }
    if (fromSetConnector || toSetConnector || sourceNode?.type === 'converterNode' || targetNode.type === 'converterNode') { return; }

    // VAR-160: dropped on one parameter of a composite — bind just that one.
    const role = compositePartRole(targetNode, connection.targetHandle);
    if (role) {
      const sourceToken = sourceNode?.type === 'collectionNode' ? connection.sourceHandle : connection.source;
      if (!sourceToken) { return; }
      const token = tokenMapRef.current.get((targetNode.data as TokenNodeData).name);
      if (!compositeAccepts(token, role, sourceNode?.data?.type as string | undefined)) {
        showToast({ severity: 'warning', message: `Cannot connect a ${String(sourceNode?.data?.type)} token to that parameter.`, duration: 4000 });
        return;
      }
      if (token) { applyCompositeEdit(token.name, role, `var(${sourceToken})`); }
      return;
    }

    // TOK-36: block cross-type connections when both ends have a known type
    const srcType = sourceNode?.data?.type;
    const tgtType = targetNode.data?.type;
    if (!canLinkTypes(srcType, tgtType)) {
      showToast({
        severity: 'warning',
        message:  `Cannot connect a ${srcType} token to a ${tgtType} token.`,
        duration: 4000,
      });
      return;
    }

    // TOK-37: pass data.onDelete so the sever button works immediately on new edges
    // (before the sync effect rebuilds all edges after the extension pushes a fresh graph)
    setEdges(eds => addEdge({
      ...connection,
      animated: false,
      type:     'bezierConnector',
      data:     { onDelete: handleDeleteEdge, onBridge: handleBridgeEdge },
    }, eds));
    // Fresh link: the target now takes the source variable as its input.
    // Routed through handleFieldChange so the value write, local refs/type
    // update, undo entry, and dirty tracking all happen in one path.
    // (The old rewriteRef message was a no-op without an oldRef.)
    // Handle ids carry the member token name when an endpoint is a collection
    // member — the write must target the member, not the collection prefix.
    // Plain VarCanvasNode handles carry the fixed id 'source'/'target' (see
    // VarCanvasNode.tsx), which isn't a token name — use the node id instead,
    // which for a plain token node already IS the token name.
    const sourceToken = sourceNode?.type === 'collectionNode' ? connection.sourceHandle : connection.source;
    const targetToken = targetNode.type === 'collectionNode' ? connection.targetHandle : connection.target;
    // Dropped on one variant of a set: that variant takes the reference.
    const modeSet = targetNode.type === 'modeSetNode' ? (targetNode.data as TokenEntry).modeSet : undefined;
    const member  = modeSet?.members.find(m => m.handleId === connection.targetHandle && m.handleId !== modeSet.ownHandleId);
    if (sourceToken && targetToken) {
      handleFieldChange(targetToken, 'value', `var(${sourceToken})`,
        member ? { selector: member.token.selector ?? '', theme: member.token.theme, oldValue: member.token.rawValue } : undefined);
    }
  }, [setEdges, handleDeleteEdge, handleBridgeEdge, handleFieldChange, applyCompositeEdit, showToast, handleConnectSets, handleAttachConverterEnd, handleSeedSet]);

  /** Diamonds are for sets, circles for tokens: a line never joins one kind to the other. */
  const isValidConnection = useCallback((c: Connection | Edge) => {
    const from = nodesRef.current.find(n => n.id === c.source);
    const to   = nodesRef.current.find(n => n.id === c.target);
    return !!from && !!to && canJoin(
      { nodeType: from.type, handleId: c.sourceHandle },
      { nodeType: to.type,   handleId: c.targetHandle },
    );
  }, []);

  const onReconnect = useCallback((oldEdge: Edge<EdgeData>, newConnection: Connection) => {
    const sourceNode = nodesRef.current.find(n => n.id === newConnection.source);
    const targetNode = nodesRef.current.find(n => n.id === newConnection.target);
    if (!targetNode) return;
    // VAR-166: a converter's edges are not references to rewrite.
    if (oldEdge.data?.converterId) { return; }
    if (sourceNode?.type === 'converterNode' || targetNode.type === 'converterNode') { return; }

    // TOK-36: block cross-type reconnections
    const srcType = sourceNode?.data?.type;
    const tgtType = targetNode.data?.type;
    if (!canLinkTypes(srcType, tgtType)) {
      showToast({
        severity: 'warning',
        message:  `Cannot connect a ${srcType} token to a ${tgtType} token.`,
        duration: 4000,
      });
      return;
    }

    // VAR-160: an end of the edge sits on a composite parameter. Unbind the
    // old parameter and bind the new one, each as a value edit on its token.
    const oldTargetNode = nodesRef.current.find(n => n.id === oldEdge.target);
    const oldRole = oldTargetNode ? compositePartRole(oldTargetNode, oldEdge.targetHandle) : null;
    const newRole = compositePartRole(targetNode, newConnection.targetHandle);
    if (oldRole || newRole) {
      const newSource = sourceNode?.type === 'collectionNode' ? newConnection.sourceHandle : newConnection.source;
      if (!newSource) { return; }
      const tokens  = tokenMapRef.current;
      const newName = (targetNode.data as TokenNodeData).name;
      if (newRole && !compositeAccepts(tokens.get(newName), newRole, srcType as string | undefined)) {
        showToast({ severity: 'warning', message: `Cannot connect a ${String(srcType)} token to that parameter.`, duration: 4000 });
        return;
      }
      // Both ends may be on the same token, so each edit starts from the last.
      const values = new Map<string, string>();    // token → its new CSS value
      const valueOf = (name: string) => values.get(name) ?? tokens.get(name)?.rawValue ?? '';
      const apply = (name: string, role: string, value: string) => {
        const token = tokens.get(name);
        if (!token) { return; }
        const r = compositeEdit(token, role, value, valueOf(name));
        if (r.kind === 'value') { values.set(name, r.value); }
        else if (r.kind === 'field') { handleCompositeFieldChange(name, role, r.value); }
      };
      if (oldRole && oldTargetNode) {
        const oldName = (oldTargetNode.data as TokenNodeData).name;
        const model   = compositeOf(tokens.get(oldName)!);
        apply(oldName, oldRole, resolveLiteral(oldEdge.source, tokens) ?? model?.fallback(oldRole) ?? '');
      }
      if (newRole) { apply(newName, newRole, `var(${newSource})`); } else { values.set(newName, `var(${newSource})`); }
      for (const [name, value] of values) { handleFieldChange(name, 'value', value); }
      return;
    }

    // reconnectEdge spreads oldEdge (which already carries data.onDelete), so the sever
    // button is preserved automatically on reconnected edges — no extra fix needed.
    setEdges(els => reconnectEdge(oldEdge, newConnection, els));
    // Handle ids carry the member token name for collection-member endpoints —
    // write to the member token, and reference the member variable, not the
    // prefix. Plain VarCanvasNode handles carry the fixed id 'source'/'target'
    // (see VarCanvasNode.tsx), which isn't a token name — use the node id
    // instead, which for a plain token node already IS the token name.
    const oldSourceNode = nodesRef.current.find(n => n.id === oldEdge.source);
    vscode?.postMessage({
      type:      'rewriteRef',
      tokenFile: targetNode.data.file,
      tokenName: targetNode.type === 'collectionNode' ? newConnection.targetHandle : newConnection.target,
      oldRef:    oldSourceNode?.type === 'collectionNode' ? oldEdge.sourceHandle : oldEdge.source,
      newRef:    sourceNode?.type === 'collectionNode' ? newConnection.sourceHandle : newConnection.source,
    });
  }, [setEdges, showToast, handleFieldChange, handleCompositeFieldChange]);

  // Spike2/L12: drag a connector from a token's source handle onto a column's
  // "+" add-token button → skip the empty create-dropdown and directly create
  // a new token there, pre-wired to the dragged-from token. buildEdges above
  // already derives the edge from the new token's var() value on the next
  // graph sync (the same as any hand-typed reference), so no manual addEdge
  // call is needed here.
  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => {
    if (connectionState.isValid || !connectionState.fromNode) return; // real connection — onConnect already handled it
    if (connectionState.fromHandle?.type !== 'source') return;
    const targetEl = event.target instanceof Element ? event.target.closest('[data-new-token-level]') : null;
    if (!targetEl) return;
    const level = Number(targetEl.getAttribute('data-new-token-level'));
    const fromNode = connectionState.fromNode;
    const sourceRef = fromNode.type === 'collectionNode' ? connectionState.fromHandle?.id : fromNode.id;
    if (!sourceRef) return;
    requestToken(level, { sourceRef });
  }, [requestToken]);

  // Close open dropdown menus when the canvas background is clicked
  const onPaneClick = useCallback(() => {
    setNewTokenMenu(null);
    setContextMenu(null);
  }, []);

  // TOK-54: shift-click range selection within a column.
  // Shift ONLY — Meta/Ctrl keep their multi-select toggle meaning, so a
  // combined chord never triggers a range.
  const onNodeClick = useCallback((e: React.MouseEvent, node: Node) => {
    setNewTokenMenu(null);
    setContextMenu(null);
    if (!isTokenNode(node)) return;

    if (e.shiftKey && !e.metaKey && !e.ctrlKey && selectionAnchorRef.current) {
      const anchorId    = selectionAnchorRef.current;
      const anchorNode  = nodesRef.current.find(n => n.id === anchorId);
      const nodeLevel   = (node.data as TokenNodeData).level;
      const anchorLevel = anchorNode ? (anchorNode.data as TokenNodeData).level : -1;

      if (anchorNode && anchorLevel === nodeLevel) {
        const colOrder      = columnOrderRef.current.get(nodeLevel) ?? [];
        // Filter to individual token nodes only (exclude collection node IDs)
        const tokenColOrder = colOrder.filter(id =>
          nodesRef.current.some(n => n.id === id && isTokenNode(n))
        );
        const anchorIdx = tokenColOrder.indexOf(anchorId);
        const targetIdx = tokenColOrder.indexOf(tokenNameOf(node));

        if (anchorIdx !== -1 && targetIdx !== -1) {
          const [from, to] = anchorIdx <= targetIdx
            ? [anchorIdx, targetIdx]
            : [targetIdx, anchorIdx];
          const rangeIds = new Set(tokenColOrder.slice(from, to + 1));
          setNodes(nds => nds.map(n => ({
            ...n,
            selected: isTokenNode(n) && rangeIds.has(tokenNameOf(n)),
          })));
          return; // anchor stays at original click point
        }
      }
    }

    // Plain or cross-column shift click: update anchor
    selectionAnchorRef.current = tokenNameOf(node);
  }, [setNodes]);

  // ── Unified drag handlers — variable-height slots, works for tokens + collections ──

  // Strip the CSS transition from the dragged nodes so they follow the cursor without lag.
  // React Flow passes every node being dragged — the whole selection — as the third argument.
  const onNodeDragStart = useCallback((_: MouseEvent | TouchEvent, draggedNode: Node, dragged: Node[] = []) => {
    if (draggedNode.id.startsWith('__col-')) return;
    const ids = new Set([draggedNode.id, ...dragged.map(n => n.id)]);
    setNodes(nds => nds.map(n =>
      ids.has(n.id)
        ? { ...n, style: { ...n.style, transition: 'none' } }
        : n,
    ));
  }, [setNodes]);

  /**
   * VAR-193: the cards moving together in this drag. `sideways` decides who is
   * in the block — a tier change takes the whole selection to the drop column,
   * a vertical drag reorders only the selected cards of the column being
   * dragged in and leaves the rest where they are.
   */
  const planBlockDrag = (draggedNode: Node, dragged: Node[], sideways: boolean) => {
    const level = (draggedNode.data as { level: number }).level;
    const members: DragMember[] = [draggedNode, ...dragged]
      .filter(n => typeof (n.data as { level?: number } | undefined)?.level === 'number')
      .map(n => ({ id: n.id, level: (n.data as { level: number }).level }));
    const ordered = orderBlock(members, columnOrderRef.current);
    // A drag that React Flow reports without the held card still moves that card.
    if (!ordered.some(m => m.id === draggedNode.id)) { ordered.push({ id: draggedNode.id, level }); }
    const { block, untouched } = splitBlock(ordered, level, sideways);
    const blockIds = block.map(m => m.id);
    const heightOf = (id: string) => slotHeight(
      id, collectionMapRef.current, expandedCollectionsRef.current, tokenMapRef.current, collapsedCompositesRef.current,
    );
    const top  = blockTop(draggedNode.position.y, draggedNode.id, blockIds, heightOf);
    const tops = stackTops(blockIds, heightOf);
    return { level, block, blockIds, untouched, top, tops };
  };

  /** The height a card takes in its column, gap included. */
  const slotOf = (id: string) => slotHeight(
    id, collectionMapRef.current, expandedCollectionsRef.current, tokenMapRef.current, collapsedCompositesRef.current,
  );

  /**
   * Put the group panels of a column where `blocks` says, while its cards are being dragged
   * or have just been dropped: the panels follow the cards, and one left with nothing in it
   * goes.
   */
  const withGroupPreview = <N extends Node>(nds: N[], level: number, blocks: readonly GroupBlock[]): N[] => {
    const prefix = `fg:${level}:`;
    const byId = new Map(blocks.map(b => [`${prefix}${b.key}`, b] as const));
    // The cards of a token's variants follow its card, wherever the drag has put it.
    return followVariantCards(nds).map(n => {
      if (n.type !== 'fileGroupNode' || !n.id.startsWith(prefix)) { return n; }
      const block = byId.get(n.id);
      if (!block) { return { ...n, hidden: true }; }
      return {
        ...n, hidden: false, position: { ...n.position, y: block.top },
        style: { ...n.style, height: block.height },
        data: { ...n.data, collapsed: block.collapsed },
      } as N;
    });
  };

  /** Where each card of the given columns sits at rest — to put untouched cards back. */
  const restingPositions = (levels: Iterable<number>) => {
    const out = new Map<string, { x: number; y: number }>();
    for (const lv of new Set(levels)) {
      const order = visibleOrder(columnOrderRef.current.get(lv) ?? [], ghostsRef.current.hiddenIds);
      const ys = layoutColumn(order, slotOf, groupingFor(lv)).y;
      const x = colXRef.current[lv] ?? lv * COL_WIDTH;
      for (const [id, y] of ys) { out.set(id, { x, y }); }
    }
    return out;
  };

  const onNodeDrag = useCallback((event: MouseEvent | TouchEvent, draggedNode: Node, dragged: Node[] = []) => {
    if (draggedNode.id.startsWith('__col-')) return;
    const level    = (draggedNode.data as { level: number }).level;
    const colMap   = collectionMapRef.current;
    const expCols  = expandedCollectionsRef.current;
    const collComp = collapsedCompositesRef.current;
    const tokMap   = tokenMapRef.current;

    // Alt+drag a single token: bypass the column X-lock so it can be dropped
    // onto a collection in any column; highlight the collection under the
    // cursor as the "add to this array" drop target.
    if (event.altKey && isTokenNode(draggedNode)) {
      const cardW  = (draggedNode.data as { cardWidth?: number }).cardWidth ?? CARD_WIDTH_DEFAULT;
      const center = { x: draggedNode.position.x + cardW / 2, y: Math.max(0, draggedNode.position.y) + ROW_HEIGHT / 2 };
      const dropTargetId = findDropCollectionId(center, nodesRef.current, colMap, expCols, tokMap);

      setNodes(nds => nds.map(n => {
        if (n.id === draggedNode.id) {
          return { ...n, position: { x: draggedNode.position.x, y: Math.max(0, draggedNode.position.y) } };
        }
        if (n.type === 'collectionNode') {
          const isDropTarget = n.id === dropTargetId;
          if ((n.data as unknown as CollectionNodeData).isDropTarget === isDropTarget) return n;
          return { ...n, data: { ...n.data, isDropTarget } };
        }
        return n;
      }));
      return;
    }

    const homeX = colXRef.current[level] ?? level * COL_WIDTH;
    // VAR-31: past the snap distance the card leaves its lane and sits over the
    // column it would land in, so the tier change is visible before release.
    const overColumn = columnAtX(
      draggedNode.position.x, homeX, colXRef.current, maxLevelRef.current, snapToleranceRef.current,
    );
    // A collapsed column shows no cards, so nothing is dropped into it.
    const candidate = overColumn !== undefined && foldedLevelsRef.current.has(overColumn) ? undefined : overColumn;
    const sideways = candidate !== undefined && candidate !== level;
    // Only the dragged cards leave the lane. Everything else in the column
    // keeps its home X — an earlier cut moved the whole column sideways with
    // the card, because this same value positions the cards being pushed out
    // of the way.
    const snapX = sideways ? (colXRef.current[candidate] ?? candidate * COL_WIDTH) : homeX;

    // VAR-193: the selection travels as a block, stacked from the card being held.
    const { blockIds, untouched, top, tops } = planBlockDrag(draggedNode, dragged, sideways);
    const inBlock      = new Set(blockIds);
    const currentOrder = columnOrderRef.current.get(level) ?? [];
    // VAR-131: with ghosts hidden the column is packed, so the drop slot has to
    // be measured against the visible cards — the stored order still has them all.
    const othersOrder  = visibleOrder(currentOrder.filter(id => !inBlock.has(id)), ghostsRef.current.hiddenIds);
    const grouping     = groupingFor(level);
    const { slot, key: overKey } = findColumnSlot(top, othersOrder, slotOf, grouping);

    // Build preview order and derive Y positions for the cards left in the column. A
    // dragged card takes on the group it is over, so the panels open up around it.
    const previewOrder = [...othersOrder];
    previewOrder.splice(slot, 0, ...blockIds);
    const previewGrouping: Grouping | undefined = grouping && overKey !== undefined
      ? { ...grouping, fileOf: id => (inBlock.has(id) ? overKey : grouping.fileOf(id)) }
      : grouping;
    const preview  = layoutColumn(previewOrder, slotOf, previewGrouping);
    const previewY = preview.y;
    // Selected cards in other columns are not part of a vertical drag: React Flow
    // moved them with the pointer, so put them back.
    const resting      = restingPositions(untouched.map(m => m.level));
    const untouchedIds = new Set(untouched.map(m => m.id));

    setNodes(nds => withGroupPreview(nds.map(n => {
      const offset = tops.get(n.id);
      if (offset !== undefined) {
        // Snapped to the column they would land in; Y follows the cursor freely.
        return { ...n, position: { x: snapX, y: top + offset } };
      }
      const rest = untouchedIds.has(n.id) ? resting.get(n.id) : undefined;
      if (rest) { return { ...n, position: rest }; }
      const newY = previewY.get(n.id);
      if (newY !== undefined) { return { ...n, position: { x: homeX, y: newY } }; }
      return n;
    }), level, preview.groups));
  }, [setNodes, groupingFor]);

  const onNodeDragStop = useCallback((event: MouseEvent | TouchEvent, draggedNode: Node, dragged: Node[] = []) => {
    if (draggedNode.id.startsWith('__col-')) return;
    const level    = (draggedNode.data as { level: number }).level;
    const colMap   = collectionMapRef.current;
    const expCols  = expandedCollectionsRef.current;
    const collComp = collapsedCompositesRef.current;
    const tokMap   = tokenMapRef.current;

    // Alt+drag drop: if released over a collection, move the token into it
    // (physically relocated to the end of the array's block) instead of
    // reordering within its own column.
    if (event.altKey && isTokenNode(draggedNode)) {
      const cardW  = (draggedNode.data as { cardWidth?: number }).cardWidth ?? CARD_WIDTH_DEFAULT;
      const center = { x: draggedNode.position.x + cardW / 2, y: Math.max(0, draggedNode.position.y) + ROW_HEIGHT / 2 };
      const dropTargetId = findDropCollectionId(center, nodesRef.current, colMap, expCols, tokMap);

      // Always clear any drop-target highlight left over from the gesture.
      setNodes(nds => nds.map(n =>
        n.type === 'collectionNode' && (n.data as unknown as CollectionNodeData).isDropTarget
          ? { ...n, data: { ...n.data, isDropTarget: false } }
          : n
      ));

      if (dropTargetId) {
        handleAddToCollection([draggedNode.id], dropTargetId);
        return; // extension pushes a fresh graph; the sync effect re-lays out nodes
      }
      // Alt was held but nothing was under the cursor — fall through to a
      // normal in-column snap-back below, same as a non-alt drag.
    }

    const homeX = colXRef.current[level] ?? level * COL_WIDTH;
    // Put every dragged card back on a transition, wherever it ends up.
    const settle = { transition: 'transform 0.2s ease-out' };

    // VAR-31: dropped on another column → re-tier, and stop. The vertical
    // position within the old column is meaningless now, so no reorder is
    // written; the extension answers with a fresh graph that re-lays out the
    // card where its new level puts it.
    const overLevel = columnAtX(
      draggedNode.position.x, homeX, colXRef.current, maxLevelRef.current, snapToleranceRef.current,
    );
    const dropLevel = overLevel !== undefined && foldedLevelsRef.current.has(overLevel) ? undefined : overLevel;
    if (dropLevel !== undefined && dropLevel !== level) {
      // VAR-193: the whole selection changes tier, not just the card held.
      const { block, blockIds, top, tops } = planBlockDrag(draggedNode, dragged, true);
      const names = block.flatMap(m => {
        const coll = colMap.get(m.id);
        return coll ? coll.tokens.map(t => t.name) : [m.id];
      });
      if (promoteToLevelRef.current(names, dropLevel)) {
        // Park the cards in the column they were dropped on, stacked in their
        // internal order. The extension's fresh graph will place them properly
        // a moment later; without this they would sit wherever the pointer let
        // go until that arrives.
        const dropX = colXRef.current[dropLevel] ?? dropLevel * COL_WIDTH;
        const inBlock = new Set(blockIds);
        setNodes(nds => nds.map(n => inBlock.has(n.id)
          ? { ...n, style: { ...n.style, ...settle }, position: { x: dropX, y: top + (tops.get(n.id) ?? 0) } }
          : n));
        return;
      }
      // Nothing moved (already at that tier) — fall through and snap back.
    }

    const lockedX = homeX;
    const hiddenIds    = ghostsRef.current.hiddenIds;
    const currentOrder = columnOrderRef.current.get(level) ?? [];
    // VAR-193: the selected cards of this column land together; selected cards
    // in other columns are not part of a vertical drop and go back to rest.
    const { blockIds, untouched, top } = planBlockDrag(draggedNode, dragged, false);
    const inBlock      = new Set(blockIds);
    const othersOrder  = visibleOrder(currentOrder.filter(id => !inBlock.has(id)), hiddenIds);
    const grouping = groupingFor(level);
    const { slot, key: overKey, intoCollapsed } = findColumnSlot(top, othersOrder, slotOf, grouping);

    // The slot is an index into the visible cards; map it back onto the stored
    // order so hidden nodes keep their anchors (and their place in the file).
    const dropOrder = reorderBlockWithHidden(currentOrder, hiddenIds, blockIds, slot);
    const dropMode  = sortModeRef.current.get(level) ?? DEFAULT_SORT_MODE;
    const fileOf    = (id: string) => fileKeyOfCard(id, colMap, tokMap);

    // VAR-170: in an Explicit column a drop is an address — a file, and the neighbours the
    // cards land between. The files are written by the extension, which says what it did.
    // Sets whose members span files are not a file, so nothing can be dropped into them.
    const refused = dropMode === 'explicit' && overKey === MULTIPLE_FILES;
    if (refused) { showToast({ severity: 'info', message: fileGroupCopy.noMultiple, duration: 4000 }); }
    const finalOrder = refused ? currentOrder : dropOrder;

    if (!refused) {
      columnOrderRef.current.set(level, finalOrder);         // persist for next effect run
      if (dropMode === 'workbench') { persistWorkbench(level, finalOrder); }

      if (dropMode === 'explicit') {
        // Kept so a drop the extension turns down (a file changed underneath it) can be undone here.
        previousExplicitRef.current = { level, order: explicitOrderRef.current.get(level) };
        explicitOrderRef.current.set(level, finalOrder);
        const targetFile = overKey ?? fileOf(blockIds[0]);
        if (targetFile && targetFile !== MULTIPLE_FILES) {
          const namesOf = (id: string) => namesOfCard(id, colMap);
          const names = blockIds.flatMap(namesOf);
          const files = new Set([targetFile, ...names.flatMap(n => { const f = tokMap.get(n)?.file; return f ? [f] : []; })]);
          vscode?.postMessage({
            type: 'moveTokens', names,
            target: { file: targetFile, ...neighboursOf(othersOrder, slot, overKey, fileOf, namesOf) },
            revs: Object.fromEntries([...files].map(f => [f, graphRef.current.fileRevs?.[f]])),
          });
        }
        // Dropped on a folded group: the cards go in, and the group opens to show them.
        if (intoCollapsed && overKey) {
          const full = groupStateKey(columnIdAt(level), overKey);
          foldTouched.current = true;
          setCollapsedGroups(prev => { const next = new Set(prev); next.delete(full); return next; });
        }
      }
    }

    // Where the cards rest now: in the group they were dropped on, which is open if it was folded.
    const landed: Grouping | undefined = grouping && !refused && overKey !== undefined
      ? {
          fileOf: id => (inBlock.has(id) ? overKey : grouping.fileOf(id)),
          isCollapsed: key => key !== overKey && grouping.isCollapsed(key),
        }
      : grouping;
    const finalLayout  = layoutColumn(visibleOrder(finalOrder, hiddenIds), slotOf, landed);
    const finalY       = finalLayout.y;
    const resting      = restingPositions(untouched.map(m => m.level));
    const untouchedIds = new Set(untouched.map(m => m.id));
    setNodes(nds => withGroupPreview(nds.map(n => {
      const rest = untouchedIds.has(n.id) ? resting.get(n.id) : undefined;
      if (rest) { return { ...n, style: { ...n.style, ...settle }, position: rest }; }
      const newY = finalY.get(n.id);
      if (newY !== undefined) {
        // Restore transition; snap to final grid position
        return { ...n, style: { ...n.style, ...settle }, position: { x: lockedX, y: newY } };
      }
      return n;
    }), level, finalLayout.groups));
  }, [setNodes, handleAddToCollection, persistWorkbench, showToast, groupingFor, columnIdAt]);

  // TOK-38 refinement: lock inline editing while Ctrl/Cmd/Shift is held
  useEffect(() => {
    const held = new Set<string>();
    const MODS = ['Meta', 'Control', 'Shift'];

    const onKeyDown = (e: KeyboardEvent) => {
      if (!MODS.includes(e.key)) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Shift') shiftHeldRef.current = true;
      const first = held.size === 0;
      held.add(e.key);
      if (first) {
        modifierActiveRef.current = true;
        setNodes(nds => nds.map(n => {
          if (!isTokenNode(n)) return n;
          if ((n.data as TokenNodeData).editingLocked) return n;
          return { ...n, data: { ...n.data, editingLocked: true } };
        }));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!MODS.includes(e.key)) return;
      if (e.key === 'Shift') shiftHeldRef.current = false;
      held.delete(e.key);
      if (held.size === 0) {
        modifierActiveRef.current = false;
        const selIds = new Set(nodesRef.current.filter(n => n.selected).map(n => n.id));
        const multi  = selIds.size > 1;
        setNodes(nds => nds.map(n => {
          if (!isTokenNode(n)) return n;
          const locked = multi && selIds.has(n.id);
          if ((n.data as TokenNodeData).editingLocked === locked) return n;
          return { ...n, data: { ...n.data, editingLocked: locked } };
        }));
      }
    };

    // Window blur (Cmd-Tab, dev-tools focus…) drops keyup events — reset all
    // modifier state so selection and editing locks can't get stuck.
    const onBlur = () => {
      held.clear();
      modifierActiveRef.current = false;
      shiftHeldRef.current      = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup',   onKeyUp);
    window.addEventListener('blur',    onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup',   onKeyUp);
      window.removeEventListener('blur',    onBlur);
    };
  }, [setNodes]);

  // TOK-55: Ctrl-A / Ctrl-D keyboard shortcuts (select-all / deselect-all)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === 'a') { e.preventDefault(); selectAll(); }
      else if (e.key === 'd') { e.preventDefault(); deselectAll(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectAll, deselectAll]);

  // `P` pins or unpins the selected tokens, as the context menu's "Pin to canvas" does.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isPinKey(e, e.target)) { return; }
      // Tokens by name, sets by their card's id: both are pinned the same way.
      const names = [...selectionRef.current.tokens, ...selectionRef.current.collections];
      if (names.length === 0) { return; }
      e.preventDefault();
      handleTogglePins(names);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleTogglePins]);

  // Spike2/L10: left-drag pans only while Space is held, so a plain left-drag
  // on the canvas rubber-band-selects tokens instead of panning by default.
  // Middle-click drag always pans regardless of Space (see panOnDrag below).
  // While held, the flow's contents are click-through (SPACE_PAN_CLASS), so the
  // press reaches the pane whatever the pointer is over.
  const [spaceHeld, setSpaceHeld] = useState(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSpacePanKey(e)) return;
      e.preventDefault(); // stop the page from scrolling, and a focused button from being pressed
      setSpaceHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      // A button focused when Space was pressed would click on release.
      if (!isTypingTarget(e.target)) e.preventDefault();
      setSpaceHeld(false);
    };
    const onBlur  = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup',   onKeyUp);
    window.addEventListener('blur',    onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup',   onKeyUp);
      window.removeEventListener('blur',    onBlur);
    };
  }, []);

  // ── E2.2 Selection → preview panel ─────────────────────────────────────────

  const onSelectionChange = useCallback(({ nodes: selected }: OnSelectionChangeParams) => {
    // Only individual token nodes feed the preview panel and multi-select state
    const tokenNodes      = selected.filter(isTokenNode);
    const collectionNodes = selected.filter(n => n.type === 'collectionNode');
    // What the actions below work on is tokens, by name: a token's card and the cards for
    // its other variants are the one token. The panel, though, shows the card itself.
    const tokenNames      = [...new Set(tokenNodes.map(tokenNameOf))];
    const isMulti         = tokenNodes.length > 1;
    const selectedSet     = new Set(tokenNodes.map(n => n.id));

    setSelectedNodeId(tokenNodes.length === 1 ? tokenNodes[0].id : null);
    setSelectedCollectionId(
      collectionNodes.length === 1 && tokenNames.length === 0 ? collectionNodes[0].id : null
    );
    setSelectedNodeIds(tokenNames);
    setSelectedCollectionIds(collectionNodes.map(n => n.id));

    // Update selection anchor on single-node selections (shift-range origin,
    // TOK-54) — but never while Shift is held: ReactFlow fires this for the
    // shift-click itself before onNodeClick computes the range, and moving
    // the anchor here would collapse the range to the end token.
    if (tokenNames.length === 1 && !shiftHeldRef.current) {
      selectionAnchorRef.current = tokenNames[0];
    }

    // Lock/unlock inline editing: locked when modifier held OR ≥2 nodes selected (TOK-38 refinement)
    setNodes(nds => nds.map(n => {
      if (!isTokenNode(n)) return n;
      const locked = modifierActiveRef.current || (isMulti && selectedSet.has(n.id));
      // Skip update when flag hasn't changed (avoid unnecessary re-renders)
      if ((n.data as TokenNodeData).editingLocked === locked) return n;
      return { ...n, data: { ...n.data, editingLocked: locked } };
    }));

    // Highlight edges connected to any selected node
    const allSelectedIds = new Set(selected.map(n => n.id));
    setEdges(eds => eds.map(e => ({
      ...e,
      selected: allSelectedIds.has(e.source) || allSelectedIds.has(e.target),
    })));
  }, [setEdges, setNodes]);

  const selectedNodeData = useMemo(() =>
    selectedNodeId ? nodesRef.current.find(n => n.id === selectedNodeId)?.data ?? null : null,
  [selectedNodeId, nodes],
  );

  const selectedCollectionData = useMemo(() => {
    if (!selectedCollectionId) return null;
    const node = nodes.find(n => n.id === selectedCollectionId);
    return node ? (node.data as unknown as CollectionNodeData) : null;
  }, [selectedCollectionId, nodes]);

  const allNodeData = useMemo(
    // Each token once: the cards for its other variants would list it again.
    () => nodes.filter(n => isTokenNode(n) && !(n.data as TokenNodeData).isVariant).map(n => n.data as TokenNodeData),
    [nodes],
  );

  // Status bar counts — one entry per depth level
  const byLevel = Array.from({ length: maxLevel + 1 }, (_, i) =>
    graph.tokens.filter(t => t.level === i).length
  );

  // ── Create-new dropdown sections (TOK-6) ───────────────────────────────────
  // Column-aware: primitives get raw scales, semantic gets design-system
  // schemas, components get element sets. Sets reference the tier below via
  // var() whenever a matching token exists — literals only as fallback.
  const tokenSections = useMemo((): MenuSection[] => {
    const level = newTokenMenu?.level ?? 0;

    /** var(name) when the token exists in the graph, otherwise the fallback literal. */
    const refOr = (name: string, fallback: string): string => {
      const all = [
        ...graphRef.current.tokens,
        ...graphRef.current.collections.flatMap(c => c.tokens),
      ];
      return all.some(t => t.name === name) ? `var(${name})` : fallback;
    };

    const singleToken = {
      id:          'single-token',
      label:       'Single token',
      description: 'Creates a single variable with a name and a value. Setting the value (colour, font, size) sets the type.',
      icon:        <Square size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level),
    };

    // VAR-160: a shadow composite, ready to edit per parameter or to bind a
    // parameter to a token by dropping a connector on its row.
    const shadowToken = {
      id:          'shadow-token',
      label:       'Shadow',
      description: 'A box-shadow with x, y, blur, spread and colour as separate parameters, each one bindable to a token.',
      icon:        <Sparkles size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level, { kind: 'shadow' }),
    };

    // VAR-159: a font — family, size, weight, line-height and style as parameters.
    const fontToken = {
      id:          'font-token',
      label:       'Font',
      description: 'A font with family, size, weight, line-height and style as separate parameters, each one bindable to a token.',
      icon:        <TypeIcon size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level, { kind: 'font' }),
    };

    // VAR-219: calc(), min(), max() or clamp(), each argument bindable to a token.
    const cssFunctionToken = {
      id:          'css-function-token',
      label:       cssFunctionCopy.menuLabel,
      description: cssFunctionCopy.menuDescription,
      icon:        <SquareFunction size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level, { kind: 'cssFunction' }),
    };

    // A colour made from another one, its opacity or its red, green and blue changed (rgb(from …)).
    const colorModifierToken = {
      id:          'color-modifier-token',
      label:       colorModifierCopy.menuLabel,
      description: colorModifierCopy.menuDescription,
      icon:        <Blend size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level, { kind: 'colorModifier' }),
    };

    // VAR-174: text content — a label, a line of microcopy.
    const textToken = {
      id:          'text-token',
      label:       'Text',
      description: 'A piece of text content, such as a button label or a line of microcopy.',
      icon:        <Quote size={14} strokeWidth={1.5} />,
      onClick:     () => requestToken(level, { kind: 'string' }),
    };

    // ── Level 0 · Primitives: raw scales ─────────────────────────────────
    if (level === 0) {
      return [{
        header: 'Primitives',
        items: [
          singleToken,
          shadowToken,
          fontToken,
          cssFunctionToken,
          colorModifierToken,
          textToken,
          {
            id:          'generate-colour-shades',
            label:       'Generate Colour Shades',
            description: 'Generates a scale of colours based on a seed colour.',
            icon:        <Palette size={14} strokeWidth={1.5} />,
            // Clear any regenerate target so this always opens the create flow.
            onClick:     () => { setRampTarget(null); setRampModalOpen(true); },
          },
          {
            id:          'generate-spacing-set',
            label:       'Generate Spacing Set',
            description: 'Generates a scale of sizes based on scales, e.g. Pseudo-Fibonacci, Power-of-two, etc.',
            icon:        <Ruler size={14} strokeWidth={1.5} />,
            // Clear any regenerate target so this always opens the create flow.
            onClick:     () => { setSpacingRegenTarget(null); setSpacingModalOpen(true); },
          },
        ],
      }];
    }

    // ── Level 1 · Semantic: design-system schemas ────────────────────────
    if (level === 1) {
      return [{
        header: 'Semantic schemas',
        items: [
          singleToken,
          shadowToken,
          fontToken,
          cssFunctionToken,
          colorModifierToken,
          textToken,
          {
            id:          'generate-material3',
            label:       'Material 3 colour scheme',
            description: 'Core M3 roles: primary, on-primary, surface, on-surface, surface-variant, outline, error.',
            icon:        <Palette size={14} strokeWidth={1.5} />,
            onClick:     () => vscode?.postMessage({
              type:  'createTokenSet',
              label: 'Material 3 scheme',
              decls: [
                { name: '--md-sys-color-primary',            value: refOr('--seed-primary', '#6750a4') },
                { name: '--md-sys-color-on-primary',         value: '#ffffff' },
                { name: '--md-sys-color-surface',            value: refOr('--shade-neutral-25', '#fef7ff') },
                { name: '--md-sys-color-on-surface',         value: refOr('--shade-neutral-950', '#1d1b20') },
                { name: '--md-sys-color-surface-variant',    value: refOr('--shade-neutral-100', '#e7e0ec') },
                { name: '--md-sys-color-on-surface-variant', value: refOr('--shade-neutral-700', '#49454f') },
                { name: '--md-sys-color-outline',            value: refOr('--shade-neutral-400', '#79747e') },
                { name: '--md-sys-color-error',              value: refOr('--seed-danger', '#b3261e') },
                { name: '--md-sys-color-on-error',           value: '#ffffff' },
              ],
            }),
          },
          {
            id:          'generate-base-roles',
            label:       'Base semantic roles',
            description: 'Minimal role set: bg, fg, muted, border, accent — the common denominator of most systems.',
            icon:        <Layers size={14} strokeWidth={1.5} />,
            onClick:     () => vscode?.postMessage({
              type:  'createTokenSet',
              label: 'Base semantic roles',
              decls: [
                { name: '--role-bg',     value: refOr('--shade-neutral-0', '#ffffff') },
                { name: '--role-fg',     value: refOr('--shade-neutral-950', '#111111') },
                { name: '--role-muted',  value: refOr('--shade-neutral-500', '#6b7280') },
                { name: '--role-border', value: refOr('--shade-neutral-250', '#d1d5db') },
                { name: '--role-accent', value: refOr('--seed-primary', '#1683ff') },
              ],
            }),
          },
        ],
      }];
    }

    // ── Level 2 · Components: element sets (frugal — more later) ─────────
    return [{
      header: 'Component sets',
      items: [
        singleToken,
        shadowToken,
        fontToken,
        cssFunctionToken,
        colorModifierToken,
        textToken,
        {
          id:          'generate-button-set',
          label:       'Button set',
          description: 'bg, text, border, radius and paddings for a primary button.',
          icon:        <Square size={14} strokeWidth={1.5} />,
          onClick:     () => vscode?.postMessage({
            type:  'createTokenSet',
            label: 'Button set',
            decls: [
              { name: '--button-bg',        value: refOr('--md-sys-color-primary', refOr('--role-accent', refOr('--seed-primary', '#1683ff'))) },
              { name: '--button-text',      value: refOr('--md-sys-color-on-primary', '#ffffff') },
              { name: '--button-border',    value: refOr('--md-sys-color-outline', refOr('--role-border', '#d1d5db')) },
              { name: '--button-radius',    value: refOr('--roundness-default', '4px') },
              { name: '--button-padding-x', value: refOr('--spacing-13', '13px') },
              { name: '--button-padding-y', value: refOr('--spacing-8', '8px') },
            ],
          }),
        },
        {
          id:          'generate-card-set',
          label:       'Card set',
          description: 'bg, border, radius, padding and shadow for a content card.',
          icon:        <Layers size={14} strokeWidth={1.5} />,
          onClick:     () => vscode?.postMessage({
            type:  'createTokenSet',
            label: 'Card set',
            decls: [
              { name: '--card-bg',      value: refOr('--md-sys-color-surface', refOr('--role-bg', '#ffffff')) },
              { name: '--card-border',  value: refOr('--md-sys-color-outline', refOr('--role-border', '#e5e7eb')) },
              { name: '--card-radius',  value: refOr('--roundness-default', '8px') },
              { name: '--card-padding', value: refOr('--spacing-13', '16px') },
              { name: '--card-shadow',  value: '0px 1px 2px 0px rgba(0,0,0,0.05)' },
            ],
          }),
        },
      ],
    }];
  }, [newTokenMenu, requestToken]);

  // Converters are made here, not by dragging between connectors: the two selected
  // sets, left read and right rewritten.
  const newTokenSections = useMemo((): MenuSection[] => {
    if (!newTokenMenu) { return tokenSections; }
    const picked = nodesRef.current.filter(n => n.type === 'collectionNode' && n.selected);
    const [input, output] = picked.length === 2
      ? [...picked].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)
      : [];
    return [...tokenSections, {
      header: converterCreate.header,
      items: [{
        id:          'create-converter',
        label:       converterCreate.label,
        description: output ? converterCreate.description : converterCreate.emptyDescription,
        icon:        <ArrowDownUp size={14} strokeWidth={1.5} />,
        // With two sets selected it starts attached to them; otherwise it is empty.
        onClick:     () => handleCreateConverter(input?.id, output?.id),
      }],
    }];
  }, [tokenSections, newTokenMenu, handleCreateConverter]);

  // ── Context menu sections (TOK-23) ──────────────────────────────────────────
  const contextMenuSections = useMemo((): MenuSection[] => {
    if (!contextMenu) return [];

    // ── Converter: pause or resume the link, or stop tracking it ───────────
    if (contextMenu.converterId) {
      const view = graphRef.current.converters?.find(c => c.id === contextMenu.converterId);
      if (!view) { return []; }
      const output  = graphRef.current.collections.find(c => c.id === view.targetId)?.label ?? 'the output set';
      // A generated set is not a reversal: there is nothing to apply or pause, only to untrack.
      const bothEnds = view.kind !== 'generator' && !!view.sourceId && !!view.targetId;
      const items: MenuItem[] = [];
      // Waiting for sets there is nothing to apply, and nothing to pause.
      if (view.status !== 'inSync' && !view.paused && bothEnds) {
        items.push({
          id: 'converter-apply', label: converterMenu.apply, description: converterMenu.applyHint(output),
          onClick: () => vscode?.postMessage({ type: 'applyConverter', id: view.id }),
        });
      }
      // A generator that follows a seed can be paused too: by hand, or by the host when it kept rewriting its set.
      const seeded = view.kind === 'generator' && !!view.seed && !!view.targetId;
      if (bothEnds || seeded) {
        items.push({
          id:      'converter-pause',
          label:   view.paused ? converterMenu.resume : converterMenu.pause,
          ...(view.paused ? { description: seeded ? converterMenu.resumeSeedHint(output) : converterMenu.resumeHint(output) } : {}),
          onClick: () => handleConverterPause(view.id, !view.paused),
        });
      }
      items.push({ id: 'converter-untrack', label: converterMenu.untrack, onClick: () => handleConverterUntrack(view.id) });
      return [{ header: converterMenu.header, items }];
    }

    // ── Array target: same verbs, applied to every member ──────────────────
    if (contextMenu.arrayId) {
      const arrayId = contextMenu.arrayId;
      const coll    = graphRef.current.collections.find(c => c.id === arrayId);
      const n       = coll?.tokens.length ?? 0;
      const overrides = graphRef.current.tierOverrides ?? {};
      const anyOverride = coll?.tokens.some(t => overrides[t.name] !== undefined) ?? false;

      const pinned = manualPins.has(arrayId);
      const arrayItems: MenuItem[] = [
        {
          id:       'pin-array',
          label:    pinned ? pinMenu.unpin : pinMenu.pin,
          icon:     pinned ? <PinOff size={14} strokeWidth={1.5} /> : <Pin size={14} strokeWidth={1.5} />,
          shortcut: pinMenu.shortcut,
          onClick:  () => handleTogglePins([arrayId]),
        },
        {
          label:    `Promote array (${n} tokens)`,
          icon:     <ArrowLeftCircle size={14} strokeWidth={1.5} />,
          disabled: contextMenu.level >= 2,
          onClick:  () => handlePromoteArray(arrayId, contextMenu.level, 1),
        },
        {
          label:    `Demote array (${n} tokens)`,
          icon:     <ArrowRightCircle size={14} strokeWidth={1.5} />,
          disabled: contextMenu.level <= 0,
          onClick:  () => handlePromoteArray(arrayId, contextMenu.level, -1),
        },
        {
          label:    'Reset to structural tier',
          icon:     <RotateCcw size={14} strokeWidth={1.5} />,
          disabled: !anyOverride,
          onClick:  () => handleResetArray(arrayId),
        },
        {
          label:   'Ungroup',
          icon:    <Ungroup size={14} strokeWidth={1.5} />,
          onClick: () => handleUngroupArray(arrayId),
        },
      ];

      // Regeneration only means something for a colour ramp with numeric steps.
      // A t-shirt scale or a typography set (family/size/weight) is grouped the
      // same way but has no lightness axis to regenerate along.
      const isNumericRamp = coll?.type === 'color'
        && (coll?.tokens.length ?? 0) > 0
        && coll.tokens.every(t => /^\d{1,4}$/.test(t.name.slice(coll.prefix.length + 1)));

      arrayItems.push({
        label:    `Regenerate shades (${n} tokens)`,
        icon:     <Palette size={14} strokeWidth={1.5} />,
        disabled: !isNumericRamp,
        onClick:  () => handleRegenerateArray(arrayId),
      });

      // Same numeric-steps gate, but for a spacing scale instead of a colour ramp.
      const isNumericSpacingSet = coll?.type === 'spacing'
        && (coll?.tokens.length ?? 0) > 0
        && coll.tokens.every(t => /^\d{1,4}$/.test(t.name.slice(coll.prefix.length + 1)));

      arrayItems.push({
        label:    `Regenerate spacing set (${n} tokens)`,
        icon:     <Ruler size={14} strokeWidth={1.5} />,
        disabled: !isNumericSpacingSet,
        onClick:  () => handleRegenerateSpacingArray(arrayId),
      });

      // "Add selection to this array" — this collection is selected AND ≥1
      // individual tokens are selected alongside it.
      if (selectedNodeIds.length >= 1 && selectedCollectionIds.length === 1 && selectedCollectionIds[0] === arrayId) {
        arrayItems.push({
          label:   `Add ${selectedNodeIds.length} token${selectedNodeIds.length === 1 ? '' : 's'} to this array`,
          icon:    <FolderPlus size={14} strokeWidth={1.5} />,
          onClick: () => handleAddToCollection(selectedNodeIds, arrayId),
        });
      }

      return [
        { header: 'Array', items: arrayItems },
        {
          header: 'Danger zone',
          items: [
            {
              label:   `Delete array (${n} tokens)`,
              icon:    <Trash2 size={14} strokeWidth={1.5} />,
              danger:  true,
              onClick: () => handleDeleteArray(arrayId),
            },
          ],
        },
      ];
    }

    // Bulk target: when the right-clicked token is part of the current
    // multi-selection (≥2 tokens), every action below applies to the WHOLE
    // selection instead of just the one token under the cursor — matching
    // the same "right-click inside a selection" convention already used by
    // the Group/Add-to-collection sections further down.
    const isBulk       = selectedNodeIds.length >= 2 && selectedNodeIds.includes(contextMenu.tokenName);
    const targetNames  = isBulk ? selectedNodeIds : [contextMenu.tokenName];
    const targetTokens = targetNames
      .map(name => graphRef.current.tokens.find(t => t.name === name)
        ?? graphRef.current.collections.flatMap(c => c.tokens).find(t => t.name === name))
      .filter((t): t is TokenEntry => !!t);

    const token      = targetTokens[0];
    const isLiteral   = !token?.refs || token.refs.length === 0;
    // Disable only when EVERY target is already at the boundary — clicking
    // otherwise promotes/demotes whichever tokens in the selection still can.
    const allAtMax    = targetTokens.length > 0 && targetTokens.every(t => t.level >= 2);
    const allAtMin    = targetTokens.length > 0 && targetTokens.every(t => t.level <= 0);
    // TOK-35: show reset when ANY target has an explicit tier override active
    const hasOverride = targetTokens.some(t => graphRef.current.tierOverrides?.[t.name] !== undefined);
    const currentType  = token ? categoryOfToken(token) : undefined;
    const bulkLabel = (base: string) => isBulk ? `${base} (${targetNames.length})` : base;
    const allPinned = targetNames.every(n => manualPins.has(n));

    const sections: MenuSection[] = [
      {
        header: 'Token',
        items: [
          {
            id:       'duplicate-token',
            label:    'Duplicate token',
            icon:     <Copy size={14} strokeWidth={1.5} />,
            // One token at a time: the copy is written on the line after its
            // original, which a multi-selection spread over files has no one of.
            disabled: isBulk || !graphRef.current.tokens.some(t => t.name === contextMenu.tokenName),
            onClick:  () => handleDuplicateToken(contextMenu.tokenName),
          },
          {
            id:       'pin-token',
            label:    allPinned ? pinMenu.unpin : pinMenu.pin,
            icon:     allPinned ? <PinOff size={14} strokeWidth={1.5} /> : <Pin size={14} strokeWidth={1.5} />,
            shortcut: pinMenu.shortcut,
            // Several at once: all come off when every one is pinned, else the rest go on.
            onClick:  () => handleTogglePins(targetNames),
          },
          {
            id:       'edit-colour',
            label:    swatchCopy.editColour,
            icon:     <Pipette size={14} strokeWidth={1.5} />,
            // A literal colour, one token at a time.
            disabled: isBulk || !canEditColour(token),
            onClick:  () => token && setColourEditTarget({ name: token.name, value: token.rawValue }),
          },
        ],
      },
      {
        header: 'Promote',
        items: [
          {
            id:          'promote-move',
            label:    bulkLabel('Promote (move)'),
            icon:     <ArrowDownCircle size={14} strokeWidth={1.5} />,
            disabled: allAtMax,
            onClick:  () => handleBulkPromote(targetNames, 1),
          },
          {
            id:          'demote-move',
            label:    bulkLabel('Demote (move)'),
            icon:     <ArrowUpCircle size={14} strokeWidth={1.5} />,
            disabled: allAtMin,
            onClick:  () => handleBulkPromote(targetNames, -1),
          },
          {
            id:          'promote-chain',
            label:    'Promote with backward chain',
            icon:     <GitFork size={14} strokeWidth={1.5} />,
            // Fundamentally single-target — chaining N different tokens to
            // one shared new primitive name isn't well-defined, so this
            // stays disabled (not hidden, for consistent affordance) during
            // a multi-selection rather than silently acting on just one.
            disabled: isBulk || !isLiteral || (token?.level ?? 0) >= 2,
            onClick:  () => handlePromoteChain(contextMenu.tokenName, contextMenu.level),
          },
          {
            id:          'reset-to-structural-tier',
            label:    bulkLabel('Reset to structural tier'),
            icon:     <RotateCcw size={14} strokeWidth={1.5} />,
            disabled: !hasOverride,
            onClick:  () => handleBulkResetOverride(targetNames),
          },
        ],
      },
      {
        header: 'Type',
        items: [
          {
            id:      'remap-as',
            label:   'Remap as…',
            icon:    <Repeat size={14} strokeWidth={1.5} />,
            submenu: TOKEN_TYPE_OPTIONS.map(({ value, label, icon }) => ({
              id:       `remap-as-${value}`,
              label:    bulkLabel(label),
              icon,
              selected: !isBulk && currentType === value,
              disabled: isBulk ? targetTokens.every(t => categoryOfToken(t) === value) : currentType === value,
              onClick:  () => handleBulkRemapType(targetNames, value),
            })),
          },
        ],
      },
      {
        header: 'Danger zone',
        items: [
          {
            id:      'delete-token',
            label:   bulkLabel('Delete'),
            icon:    <Trash2 size={14} strokeWidth={1.5} />,
            danger:  true,
            onClick: () => isBulk ? handleDeleteBulk(targetNames) : handleDeleteToken(contextMenu.tokenName),
          },
        ],
      },
    ];

    // "Group" section only appears when this node is part of a multi-selection
    const groupItems: MenuItem[] = [];
    if (selectedNodeIds.length >= 2 && selectedNodeIds.includes(contextMenu.tokenName)) {
      groupItems.push({
        label:   `Group ${selectedNodeIds.length} tokens as collection`,
        icon:    <Layers size={14} strokeWidth={1.5} />,
        onClick: handleGroupSelected,
      });
    }
    // "Add selection to <collection>" — ≥1 tokens (including this one) plus
    // exactly one collection are selected together.
    if (
      selectedNodeIds.length >= 1 && selectedNodeIds.includes(contextMenu.tokenName) &&
      selectedCollectionIds.length === 1
    ) {
      const targetColl = graphRef.current.collections.find(c => c.id === selectedCollectionIds[0]);
      if (targetColl) {
        groupItems.push({
          label:   `Add ${selectedNodeIds.length} token${selectedNodeIds.length === 1 ? '' : 's'} to ${targetColl.label}`,
          icon:    <FolderPlus size={14} strokeWidth={1.5} />,
          onClick: () => handleAddToCollection(selectedNodeIds, targetColl.id),
        });
      }
    }
    if (groupItems.length > 0) {
      sections.push({ header: 'Group', items: groupItems });
    }

    return sections;
  }, [contextMenu, handleConverterPause, handleConverterUntrack, selectedNodeIds, selectedCollectionIds, handleDeleteToken, handleDuplicateToken, handlePromoteChain, handleGroupSelected, handlePromoteArray, handleResetArray, handleDeleteArray, handleUngroupArray, handleAddToCollection, handleRegenerateArray, handleRegenerateSpacingArray, handleBulkPromote, handleBulkResetOverride, handleBulkRemapType, handleDeleteBulk, manualPins, handleTogglePins]);

  return (
    <div
      data-theme={theme}
      style={{
        display:       'flex',
        flexDirection: 'column',
        height:        '100vh',
        overflow:      'hidden',
        background:    'var(--surface-app)',
      }}
    >
      <Header
        id="ta-header"
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        searchChips={searchChips}
        onRemoveChip={handleRemoveChip}
        onPopChip={handlePopChip}
        onClearChips={handleClearChips}
        themeMode={themeMode}
        onThemeModeChange={setThemeMode}
        onPreferencesClick={() => setPreferencesOpen(true)}
        onAddClick={e => handleNewToken(0, e)}
        onSetupClick={() => setStartupOpen(true)}
        onReloadClick={() => vscode?.postMessage({ type: 'reloadView' })}
      />

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar
          id="ta-sidebar"
          width={sidebar.width}
          collapsed={sidebar.collapsed}
          onToggleCollapsed={sidebar.toggle}
          categories={sidebarCategories}
          filesHeight={sidebarFilesHeight}
          onFilesHeightChange={handleFilesHeightChange}
          activeCategories={activeFilter}
          onCategoryClick={(cat, additive) => setActiveFilter(prev => nextCategorySelection(prev, cat, additive))}
          variants={variants}
          activeVariants={activeVariantIds}
          onVariantClick={handleVariantClick}
          onVariantAxisClick={isJsonSource ? undefined : handleVariantAxisClick}
          onVariantAllClick={handleVariantAllClick}
          files={graph.files}
          filesWithTokens={filesWithTokens}
          activeFiles={activeFiles}
          onFileClick={(file, additive) => setActiveFiles(prev => nextFileSelection(prev, file, additive))}
          onFileOpen={file => vscode.postMessage({ type: 'openFile', file })}
          hideNonActiveFile={hideNonActiveFile}
          onHideNonActiveFileChange={setHideNonActiveFile}
          onManageFiles={() => setFilesManagerOpen(true)}
          keepFilesSection={hasScope(fileScope)}
        />
        <GripHandle label={sidebarCopy.resize} onResizeStart={sidebar.grip.onResizeStart} onResize={sidebar.grip.onResize} />

        {/* ── React Flow graph ──────────────────────────────────── */}
        <div style={{ flex: 1, position: 'relative' }}>
          <ReactFlow
            nodes={nodes}
            edges={linesInOrder}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onReconnect={onReconnect}
            isValidConnection={isValidConnection}
            onConnectEnd={onConnectEnd}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onSelectionChange={onSelectionChange}
            onPaneClick={onPaneClick}
            onNodeClick={onNodeClick}
            onNodeMouseEnter={handleNodeMouseEnter}
            onNodeMouseLeave={handleNodeMouseLeave}
            onNodeContextMenu={handleNodeContextMenu}
            onSelectionContextMenu={handleSelectionContextMenu}
            // Empty canvas has no context menu of its own; swallow the native one.
            onPaneContextMenu={e => e.preventDefault()}
            onInit={instance => { rfInstanceRef.current = instance; }}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            multiSelectionKeyCode={['Meta', 'Control']}
            // Middle-click always pans (button 1); left-click only pans while
            // Space is held, otherwise it rubber-band-selects (selectionOnDrag).
            panOnDrag={spaceHeld ? [0, 1] : [1]}
            selectionOnDrag={!spaceHeld}
            className={spaceHeld ? SPACE_PAN_CLASS : undefined}
            defaultEdgeOptions={{ animated: false, type: 'bezierConnector' }}
            defaultViewport={{ x: 20, y: DEFAULT_VIEWPORT_Y, zoom: 1 }}
            maxZoom={maxZoomScale(maxZoom)}
            translateExtent={[[-20, TRANSLATE_EXTENT_Y], [Infinity, Infinity]]}
            style={{ background: 'var(--surface-workspace)' }}
          >
            {/* ── GRID background ──────────────────────────────────── */}
            <Background color="var(--outline-default)" gap={8} size={1} />
            <ClampZoom maxZoom={maxZoomScale(maxZoom)} />
            <FloatingToolbar
              highlightDeps={highlightDeps}
              onHighlightDepsChange={handleHighlightDepsChange}
              isolationLocked={isolationLock !== null}
              hideGhosts={hideGhosts}
              onHideGhostsChange={handleHideGhostsChange}
              importChains={showImportChains}
              onImportChainsChange={setShowImportChains}
              importChainsAvailable={importChainsAvailable}
              onClearPins={handleClearPins}
              pinCount={manualPins.size}
            />
            <CanvasCorner>
              <Controls showInteractive={false} orientation="horizontal">
                <ZoomResetButton />
              </Controls>
            </CanvasCorner>
            <NewTokenOverlay onNewToken={handleNewToken} bottomYByLevel={bottomYByLevel} maxLevel={maxLevel} colX={colX} cardWidthOf={cardWidthOf} foldedLevels={foldedLevels} />
            <ColumnHeaderOverlay headers={columnHeaders} />
            <ColumnSeparatorOverlay
              boxes={layout.boxes} onResize={handleColumnResize}
              onInsertColumn={(id, action) => handleColumnAction(id, action)}
            />
          </ReactFlow>
        </div>

        {/* ── E2.2 Preview panel ────────────────────────────────── */}
        {(selectedNodeData || selectedCollectionData) && (
          <>
            <GripHandle onResize={delta => setPreviewWidth(w => previewWidthAfter(w, delta))} />
            <TokenPreviewPanel
              token={selectedNodeData ?? undefined}
              collection={selectedCollectionData ?? undefined}
              allTokens={allNodeData}
              collapsed={previewCollapsed}
              expandedWidth={previewWidth}
              onToggleCollapse={() => setPreviewCollapsed(c => !c)}
              onClose={() => { setSelectedNodeId(null); setSelectedCollectionId(null); }}
              onFileOpen={(file, line) => vscode.postMessage({ type: 'openFile', file, line })}
              onFocusToken={handleFocusToken}
              // Written to CSS only for now: a JSON project's set is a group of its own.
              {...(isJsonSource ? {} : {
                onDeleteMember: (name: string, collectionId: string) => handleSetMemberAction('delete', name, collectionId),
                onUnlinkMember: (name: string, collectionId: string) => handleSetMemberAction('unlink', name, collectionId),
              })}
            />
          </>
        )}
      </div>

      <BottomBar
        id="ta-bottombar"
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
      />

      <StatusBar
        id="ta-statusbar"
        connected={connected}
        totalTokens={graph.tokens.length}
        byLevel={byLevel}
        fileCount={graph.files.length}
        activeFilesLabel={selectedFilesLabel(activeFiles)}
      />

      <StartupModal
        open={startupOpen}
        theme={theme}
        currentSource={sourceMode}
        currentStealth={stealth}
        onClose={() => setStartupOpen(false)}
        onSubmit={(source, stealthOn) => {
          // First: a stylesheet made from scratch below is written with or without its comment.
          if (stealthOn !== stealth) { changeStealth(stealthOn); }
          // Choosing the source again re-reads the whole project, so not when it is the same one.
          if (source !== sourceMode) { vscode?.postMessage({ type: 'setSourceOfTruth', source }); }
          // SPIKE01: "from scratch" scaffolds a fresh token stylesheet and
          // registers it as the write-back target. Only on the very first
          // run — re-running project setup must not clobber the existing
          // stylesheet with a fresh scaffold.
          if (source === 'scratch' && !sourceMode) {
            vscode?.postMessage({ type: 'createDesignSystem', name: 'My Design System' });
          }
          // Browser dev host has no sidecar — persist locally so the modal
          // stays first-run-only there too.
          if (!isVsCodeHost) { localStorage.setItem(SETUP_LS_KEY, source); }
          setSourceMode(source);
          setStartupOpen(false);
        }}
      />

      <PreferencesModal
        open={preferencesOpen}
        onClose={() => setPreferencesOpen(false)}
        theme={theme}
        maxZoom={maxZoom}
        onMaxZoomChange={setMaxZoom}
        snap={{ value: snapTolerance, min: XDRAG_SNAP_MIN, max: XDRAG_SNAP_MAX, onChange: setSnapTolerance }}
        groupModes={{ checked: groupModes, onChange: setGroupModes }}
        stealth={{ checked: stealth, onChange: changeStealth }}
      />

      {/* ── Generate / Regenerate Shades Set modal (TOK-6 / TOK-28) ─── */}
      <ColourRampModal
        open={rampModalOpen}
        onClose={closeRampModal}
        theme={theme}
        regenerate={rampTarget ?? undefined}
        {...(rampSeed?.colour ? { initialSeed: rampSeed.colour } : {})}
        {...(rampSeed?.params ? { initialParams: rampSeed.params } : {})}
        {...(rampSeed?.token ? { seedToken: rampSeed.token } : {})}
        onGenerate={(prefix, ramp, used) => {
          // Stage the generated ramp as a collection. Write-back to files is
          // TOK-12; here we hand the extension the prefix + generated members,
          // and what made them so the set can be regenerated as it was.
          vscode?.postMessage({
            type:   'generateShades',
            prefix,
            tokens: ramp.map(s => ({ step: s.step, hex: s.hex })),
            generator: { seedColour: used.seedColour, params: used.params },
          });
        }}
        onRegenerate={(prefix, ramp, used) => {
          // The extension owns the mapping from generated steps onto existing
          // variable names — it is the side that knows what is on disk.
          const card = rampSeed ? graphRef.current.collections.find(c => c.id === rampSeed.cardId) : undefined;
          const linked = rampSeed?.token;
          const had = card ? generatorOf(graphRef.current.converters, card.id) : undefined;
          const id = newConverterId((graphRef.current.converters ?? []).map(v => v.id));
          // A seed token dropped on the set joins them; that is undone as one converter is.
          if (card && linked && !had) {
            const displaced = writerOf(card.id);
            setUndoStack(s => [...s, { kind: 'converter', id, change: 'create', ...(displaced ? { displaced } : {}) }]);
            setRedoStack([]);
          }
          postRegenerate(prefix, ramp, {
            ...(card ? { target: refOfCard(card) } : {}),
            ...(linked ? { id, seed: linked, takeOver: true, seedSync: seedHexOf(used.seedColour) } : { seedColour: used.seedColour }),
            params: used.params,
          });
        }}
      />

      {/* ── Edit Color modal — one colour token ──────────────────────── */}
      <ColourEditModal
        open={colourEditTarget !== null}
        onClose={() => setColourEditTarget(null)}
        theme={theme}
        token={colourEditTarget ?? undefined}
        onApply={(name, value) => handleFieldChange(name, 'value', value)}
      />

      {/* ── File Management modal (VAR-75) ──────────────────────────── */}
      <FilesManagerModal
        open={filesManagerOpen}
        onClose={() => setFilesManagerOpen(false)}
        theme={theme}
        files={graph.files}
        tokens={graph.tokens}
        scope={fileScope}
        picked={pickedFiles}
        onPickConsumed={() => setPickedFiles(null)}
        onPick={() => vscode?.postMessage({ type: 'pickFiles' })}
        onSubmit={scope => vscode?.postMessage({ type: 'setFileScope', scope })}
        onFileOpen={file => vscode.postMessage({ type: 'openFile', file })}
      />

      {/* ── New CSS function modal (VAR-219) ─────────────────────────── */}
      <CssFunctionModal
        open={cssFunctionFor !== null}
        onClose={() => setCssFunctionFor(null)}
        theme={theme}
        taken={new Set([...graph.tokens.map(t => t.name), ...graph.collections.flatMap(c => c.tokens.map(t => t.name))])}
        onCreate={({ name, value }) => vscode?.postMessage({ ...cssFunctionFor, name, value })}
      />

      {/* ── New colour modifier modal ─────────────────────────────────── */}
      <ColorModifierModal
        open={colorModifierFor !== null}
        onClose={() => setColorModifierFor(null)}
        theme={theme}
        taken={new Set([...graph.tokens.map(t => t.name), ...graph.collections.flatMap(c => c.tokens.map(t => t.name))])}
        initialSource={colorModifierFor?.source ?? firstColourSource}
        suggestions={suggestionIndex.color}
        resolve={resolveColourValue}
        onCreate={({ name, value }) => vscode?.postMessage({ ...colorModifierFor?.payload, name, value })}
      />

      {/* ── Generate / Regenerate Spacing Set modal ─────────────────── */}
      <SpacingScaleModal
        open={spacingModalOpen}
        onClose={() => { setSpacingModalOpen(false); setSpacingRegenTarget(null); }}
        theme={theme}
        regenerate={spacingRegenTarget ?? undefined}
        onGenerate={(prefix, steps, unit) => {
          vscode?.postMessage({
            type:   'generateSpacingSet',
            prefix,
            tokens: steps.map(s => ({ step: s.step, value: formatSpacingValue(s.value, unit) })),
          });
        }}
        onRegenerate={(prefix, steps, unit) => {
          vscode?.postMessage({
            type:   'regenerateSpacingSet',
            prefix,
            tokens: steps.map(s => ({ step: s.step, value: formatSpacingValue(s.value, unit) })),
          });
        }}
      />

      {/* ── Create-new dropdown (TOK-6) ───────────────────────── */}
      <Menu
        open={newTokenMenu !== null}
        sections={newTokenSections}
        onClose={() => setNewTokenMenu(null)}
        position={newTokenMenu ? { x: newTokenMenu.x, y: newTokenMenu.y } : undefined}
        theme={theme}
        minWidth={280}
      />

      {/* ── Context menu (TOK-23) ─────────────────────────────── */}
      <Menu
        open={contextMenu !== null}
        sections={contextMenuSections}
        onClose={() => setContextMenu(null)}
        position={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : undefined}
        theme={theme}
      />

      {/* ── Promote with backward chain modal (TOK-7) ─────────── */}
      <Modal
        title="Promoting token"
        open={promoteChainFor !== null}
        onClose={() => setPromoteChainFor(null)}
        theme={theme}
        footer={
          <ModalFooter
            onCancel={() => setPromoteChainFor(null)}
            onConfirm={handleChainConfirm}
          />
        }
      >
        <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.5, opacity: 0.75 }}>
          A new primitive token will be created holding the literal value of{' '}
          <code style={{ fontFamily: 'monospace', fontSize: 12 }}>{promoteChainFor?.tokenName}</code>.
          The original token will be updated to reference it.
        </p>
        <label style={{ display: 'block', marginBottom: 6, fontSize: 12, fontWeight: 600, opacity: 0.6 }}>
          New primitive token name
        </label>
        <input
          autoFocus
          value={newPrimitiveName}
          onChange={e => setNewPrimitiveName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleChainConfirm(); }}
          placeholder="--color-brand-base"
          style={{
            width:        '100%',
            boxSizing:    'border-box',
            padding:      '6px 8px',
            fontSize:     13,
            fontFamily:   'monospace',
            border:       '1px solid var(--outline-default)',
            borderRadius: 4,
            background:   'var(--surface-node)',
            color:        'var(--text-primary)',
            outline:      'none',
          }}
        />
      </Modal>

      {/* ── Group as collection modal (TOK-2) ─────────────────── */}
      <Modal
        title="Group as collection"
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        theme={theme}
        footer={
          <ModalFooter
            onCancel={() => setGroupModalOpen(false)}
            onConfirm={handleCreateGroup}
          />
        }
      >
        <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.5, opacity: 0.75 }}>
          {selectedNodeIds.length} token{selectedNodeIds.length !== 1 ? 's' : ''} will be
          grouped into a named collection.
        </p>
        <label style={{ display: 'block', marginBottom: 6, fontSize: 12, fontWeight: 600, opacity: 0.6 }}>
          Collection name
        </label>
        <input
          autoFocus
          value={collectionLabel}
          onChange={e => setCollectionLabel(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleCreateGroup(); }}
          placeholder="color-scale"
          style={{
            width:        '100%',
            boxSizing:    'border-box',
            padding:      '6px 8px',
            fontSize:     13,
            fontFamily:   'Inter, sans-serif',
            border:       '1px solid var(--outline-default)',
            borderRadius: 4,
            background:   'var(--surface-node)',
            color:        'var(--text-primary)',
            outline:      'none',
          }}
        />
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} theme={theme} />
      {/* Cut / Copy / Paste / Select all for every in-line text field */}
      <FieldEditMenu theme={theme} />
    </div>
  );
}
