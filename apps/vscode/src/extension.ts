import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';
import type { Root } from 'postcss';
import { declScope } from './lib/cssScope';
import { inferDtcgType } from './lib/dtcgType';
import { fontToDtcg, parseFont } from './lib/font';
import { parseShadow, shadowToDtcg } from './lib/shadow';
import { resolveThemedTokens } from './lib/themedGraph';
import { importEdges, keepSavedOrder, orderKnownFiles, type ImportEdge, type LoadOrderMethod } from './lib/importGraph';
import { inferJsonThemes } from './lib/themeInference';
import { unsavedText } from './lib/openDocs';
import { parseCssText } from './lib/cssParse';
import { normaliseColumns, type ColumnRecord } from './lib/columns';
import {
  addConverter, attachConverterEnd, buildCompareCtx, evaluateConverter, findCard, isGenerator, newConverterId, refOfCard, renameSeedRefs, renameSetRefs, setHash, syncConverters, upsertGenerator,
  normaliseGeneratorParams, normaliseSeedColour, markGeneratorSeed, sameRef, USER_CONVERTER_ID, viewConverters,
  type ConverterView, type SetRef, type SidecarConverter,
} from './lib/converters';
import { planReversalCss, planReversalJson } from './lib/converterApply';
import { fileRevsOf, staleFiles } from './lib/fileRev';
import { moveMessage } from './lib/moveMessages';
import { setMemberMessage } from './lib/setMemberMessages';
import { inlineDeletedRefs, literalValue, pasteUnderSet, readsToken, unlinkInText, withoutUnlinked } from './lib/setMembers';
import { loadedAfterDependents, planJsonMove, planMove } from './lib/moveTokens';
import { normaliseRemapCategory, remapDisplayType, remapJsonValue, remapSpec, valueFitsCategory, type RemapCategory } from './lib/remap';
import { autoPaused, describeReversal, generatorRefusal } from './lib/converterMessages';
import { literalResolver, loopedConverters } from './lib/converterLoops';
import { AutoWriteGuard } from './lib/autoWriteGuard';
import { setViewOf } from './lib/setMapping';
import { applyOverridesToSet, mergeTierOverrides } from './lib/tierOverrides';
import {
  converterFields, mergeSidecar, normaliseConverters, normaliseRef, normaliseDismissed, normaliseFileOrder, normaliseSidebarFilesHeight, normaliseIdList, foldStateFields, splitSidecar,
} from './lib/sidecar';
import { addIgnores, normaliseStealth, removeIgnores, stealthFields, stealthMessage, type StealthState } from './lib/stealth';
import {
  extractRefs,
  computeLevels,
  computeTypes,
  describeCssThemes,
  inferTokenType,
  detectCollections,
  tagThemeCollections,
  resolveNewTokenValue,
  type TokenEntry,
  type CollectionEntry,
  type TokenGraph,
  type TflowCollection,
} from './tokenParser';
import { initColor, oklabDistance } from './color';
import { withSourcePositions } from './lib/sourceOrder';
import { readDtcgMeta, type DtcgGroup } from './dtcg';
import {
  scanSdConfig,
  resolveBuilds,
  globsFromTokenFiles,
  looksLikeTokenFile,
  orderFilesBySources,
  SD_CONFIG_NAMES,
  type SdBuild,
} from './lib/sdConfigScan';
import { toWorkspaceRelative } from './lib/paths';
import { readTokensViaSd, type JsonTokenEntry } from './lib/sdReader';
import {
  applyFileScope, dropExcludedTokens, isCompatibleFile, isWorkspaceRelative, normaliseScope, pickColumnTargetFile,
  withExtraSources, EMPTY_FILE_SCOPE, type FileScope, type ScopeMode,
} from './lib/fileScope';
import {
  setTokenValue,
  setTokenAlias,
  setTokenExtension,
  duplicateTokenAfter,
  clearAlias,
  rewriteAliases,
  renameKey,
  insertTokens,
  removeAtPath,
  scaffoldTokenFile,
  hasToken,
  defaultValueFor,
  coerceJsonValue,
  setTokenType,
  cssValueToDtcg,
  dtcgTypeFor,
  leafKeyFor,
  type NewJsonToken,
} from './lib/jsonEdit';
import {
  planArrayRename,
  renameTokensInText,
  insertDecls,
  insertSet,
  removeDecls,
  scanDecls,
  scaffoldStylesheet,
  setDeclValues,
  takeDecls,
  type NewDecl,
} from './lib/writeback';
import {
  readExistingShades,
  planShadeRegeneration,
  type RegenPlan,
} from './lib/shadeRegen';

// ── Types (re-exported from tokenParser for external consumers) ────────────

export type { TokenEntry, CollectionEntry, TokenGraph, TflowCollection } from './tokenParser';

// ── Default tier labels ────────────────────────────────────────────────────

const DEFAULT_TIERS: Record<string, string> = {
  '0': 'Primitive',
  '1': 'Semantic',
  '2': 'Component',
};

// ── Pure text helpers ──────────────────────────────────────────────────────

/** Replace all var(--oldRef) with var(--newRef) in text. Pure, no I/O. */
export function rewriteRefInText(text: string, oldRef: string, newRef: string): string {
  const escaped = oldRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`var\\(\\s*${escaped}\\s*\\)`, 'g'), `var(${newRef})`);
}

/** Ensure a token prefix carries the `--` that makes it a custom property. */
export function normaliseTokenPrefix(prefix: string): string {
  const bare = prefix.trim().replace(/^-+/, '');
  return `--${bare}`;
}

/** Rename a CSS custom-property declaration and all same-file var() usages in text. Pure, no I/O. */
function renameDeclInText(text: string, oldName: string, newName: string): string {
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text
    .replace(new RegExp(`(?<=^\\s*)${escaped}(?=\\s*:)`, 'gm'), newName)
    .replace(new RegExp(`var\\(\\s*${escaped}\\s*\\)`, 'g'), `var(${newName})`);
}

// ── Pre-save edit staging (TOK-19 enabler) ────────────────────────────────
//
// Collects file-text replacements in memory so multiple promote/rename edits
// (TOK-7) can be applied without a per-operation buildTokenGraph disk rebuild.
// _commitStage() writes everything as a single WorkspaceEdit — one Undo step.

export class EditStage {
  private readonly _overlay = new Map<string, string>();

  /** In-memory text for absPath if staged; undefined means fall through to disk. */
  getText(absPath: string): string | undefined {
    return this._overlay.get(absPath);
  }

  /** Stage a full-file replacement (overwrites any prior staging for this path). */
  put(absPath: string, newText: string): void {
    this._overlay.set(absPath, newText);
  }

  get isEmpty(): boolean { return this._overlay.size === 0; }

  /** Iterate staged entries — used by the caller's commit loop. */
  entries(): IterableIterator<[string, string]> {
    return this._overlay.entries();
  }

  /** Discard all staged changes without writing anything. */
  discard(): void { this._overlay.clear(); }
}

// ── TOK-34: module-level rewrite helper ──────────────────────────────────────
//
// Reads current file text (from stage overlay or VS Code buffer), applies a
// var() reference rewrite, and stages the result. Callable from any context that
// holds an EditStage — not just from within VarCanvasPanel.
//
// Commit the stage with VarCanvasPanel._commitStage() (or your own WorkspaceEdit
// loop) once all edits are accumulated.

export async function stageRewriteRef(
  stage:         EditStage,
  workspaceRoot: string,
  tokenFile:     string,
  oldRef:        string | undefined,
  newRef:        string,
): Promise<void> {
  if (!oldRef) { return; }
  const absPath = path.join(workspaceRoot, tokenFile);

  // Read from in-memory overlay first; fall back to VS Code's text buffer.
  let text = stage.getText(absPath);
  if (text === undefined) {
    try {
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath));
      text = doc.getText();
    } catch { return; }
  }

  const newText = rewriteRefInText(text, oldRef, newRef);
  if (newText !== text) { stage.put(absPath, newText); }
}

// ── Activation ────────────────────────────────────────────────────────────

export function activate(context: vscode.ExtensionContext) {
  // Every feature is free for individuals (VAR-225): nothing here checks a tier or a licence.
  context.subscriptions.push(
    vscode.commands.registerCommand('varcanvas.open', () => {
      VarCanvasPanel.createOrShow(context.extensionUri, vscode.ViewColumn.One);
    }),
  );
}

export function deactivate() {}

// ── WebView Panel ─────────────────────────────────────────────────────────

/** A generator the webview sent that passed the host's checks (VAR-33). */
interface CheckedGenerator {
  id?: string; target: SetRef; seed?: string; seedColour?: string;
  /** The seed token's colour the set was generated from, as the webview resolved it. */
  seedSync?: string;
  params: ReturnType<typeof normaliseGeneratorParams>; takeOver: boolean;
  /** Names of the target set's tokens, so a seed that is one of them can be refused. */
  members: string[];
}

class VarCanvasPanel {
  public static currentPanel: VarCanvasPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];
  /** In-memory staging layer for multi-step promote/rename ops (TOK-7). */
  private readonly _stage = new EditStage();
  /**
   * Serializes webview message handling. The webview posts writes with no
   * debounce/busy-guard, and JSON-mode writes round-trip through disk
   * (Style Dictionary reads/`_commitStage` saves) — without this queue, two
   * messages fired back-to-back could interleave a stale `_graph()` read
   * with another operation's in-flight save. Each message chains onto it via
   * `.then()`; `.catch()` at the call site keeps one failure from wedging
   * the queue for subsequent messages.
   */
  private _msgQueue: Promise<void> = Promise.resolve();
  /** Per-token level overrides applied after buildTokenGraph (TOK-7 Promote-move). */
  private _tierOverrides   = new Map<string, number>();
  /** Per-token category overrides ("Remap as…") applied after buildTokenGraph. */
  private _typeOverrides   = new Map<string, RemapCategory>();
  /** Manually curated collections created in the webview (TOK-2). */
  private _tflowCollections: TflowCollection[] = [];
  /** Collection ids ("Ungroup") suppressed from grouping — pure view-model,
   *  never touches the CSS var() declarations that made up the array. */
  private _dissolvedCollections = new Set<string>();
  /**
   * Set members taken out of their set from the panel ("Unlink"). A set is found by
   * its members' names, so this is what keeps an unlinked `--brand-500` out of `--brand`.
   */
  private _unlinkedMembers = new Set<string>();
  /**
   * Edits to a set member the canvas can undo and redo by putting each file's text
   * back: deleting one rewrites every token that read it. Kept while the panel is open,
   * like the canvas's own history.
   */
  private readonly _fileOps = new Map<string, FileOp>();
  /**
   * VAR-166: tracked converters between two sets, and the detected ones the
   * user removed (so they are not detected again). Persisted in the sidecar.
   */
  private _converters: SidecarConverter[] = [];
  private _dismissedConverters: string[] = [];
  /** Converters untracked this session, kept so Undo can bring the very same record back. */
  private _removedConverters = new Map<string, SidecarConverter>();
  /** VAR-194: the columns the user has shaped — ids, positions, titles, widths, sort. */
  private _columns: ColumnRecord[] = [];
  /** Where the user dragged the sidebar's FILES list to (px). Undefined until they have. */
  private _sidebarFilesHeight: number | undefined;
  /** VAR-200: the sets the user opened and the effect cards they folded. Both survive a reload. */
  private _expandedCollections: string[] = [];
  private _collapsedComposites: string[] = [];
  private _collapsedFileGroups: string[] = [];
  /** VAR-202: the variants the canvas is filtered to in a CSS project (JSON uses the active theme). */
  private _activeVariants: string[] = [];
  /** Tokens the user pinned to the canvas: shown whatever the filters say. */
  private _pinnedTokens: string[] = [];
  /** A reconcile is running — the graph push it causes must not start another. */
  private _reconciling = false;
  /**
   * The input+output state a reconcile last tried for each converter. Trying the
   * same state again cannot go differently, and would loop through the file
   * watcher forever when a write cannot take (a declaration it cannot see).
   */
  private _reconcileAttempts = new Map<string, string>();
  /** A reconcile is waiting its turn on the queue: another graph push need not ask for one. */
  private _reconcileQueued = false;
  /** Stops a converter that keeps rewriting its set on its own (lib/autoWriteGuard.ts). */
  private readonly _autoWrites = new AutoWriteGuard();
  /** Pending refresh after a file change: several changes close together are one rebuild. */
  private _refreshTimer: ReturnType<typeof setTimeout> | undefined;
  /** Sidecar keys this build does not own — carried through every save, never dropped. */
  private _sidecarExtra: Record<string, unknown> = {};
  /** SPIKE01: workspace-relative CSS file that write-back targets (createDesignSystem). */
  private _sourceOfTruth: string | undefined;
  /**
   * VAR-172: cascade order of the token files, and how it was arrived at.
   * Persisted because a user-defined order has nowhere else to live, and
   * because a project whose order cannot be derived should not silently get a
   * different guess on every reload.
   */
  private _fileOrder: string[] = [];
  private _fileOrderMethod: LoadOrderMethod = 'unknown';
  /** SPIKE01: workflow mode chosen in the StartupModal ('scratch' | 'css' | 'json'). */
  private _sourceMode: string | undefined;
  /** No comments in the token files, and the sidecar kept out of git (lib/stealth.ts). */
  private _stealth: StealthState = { on: false, ignored: [] };
  /** Theme (SD build) whose tokens the canvas is showing. JSON mode only. */
  private _activeTheme: string | undefined;
  /**
   * Discovered Style Dictionary builds, cached because finding them means
   * globbing the workspace and, in the worst case, sniffing every JSON file in
   * it — far too expensive to repeat on each of the several graph reads a
   * single edit performs. Invalidated when a config or setting changes.
   */
  private _builds: SdBuild[] | undefined;
  /**
   * VAR-75 FilesManager: the user's include/exclude correction on top of file
   * auto-detection. Workspace-relative paths, persisted in the sidecar.
   */
  private _fileScope: FileScope = EMPTY_FILE_SCOPE;
  /**
   * Last graph that built cleanly. A broken alias or a mistyped glob makes
   * Style Dictionary throw for a whole build; serving the previous graph keeps
   * the canvas populated instead of blanking it while the user fixes the file.
   */
  private _lastGoodGraph: TokenGraph | undefined;

  public static createOrShow(extensionUri: vscode.Uri, column: vscode.ViewColumn) {
    if (VarCanvasPanel.currentPanel) {
      VarCanvasPanel.currentPanel._panel.reveal(column);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      'varcanvas',
      'Token Graph',
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'out', 'webview')],
      }
    );
    VarCanvasPanel.currentPanel = new VarCanvasPanel(panel, extensionUri);
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    this._panel.webview.html = this._buildHtml();
    this._loadSidecar(); // restore tier overrides + manual collections

    // Webview message handler
    this._panel.webview.onDidReceiveMessage(
      (message) => {
        // Serialize message handling: chain each message onto a queue so a
        // write's full round trip (including the Style-Dictionary disk
        // read/save in JSON mode, see _commitStage) finishes before the next
        // message's handler starts. The webview has no debounce/busy-guard on
        // its postMessage calls, so without this two edits fired back-to-back
        // could interleave a stale `_graph()` read with an in-flight
        // `_commitStage()` save — the dirty-buffer race SPIKE01 flagged.
        this._msgQueue = this._msgQueue
          .then(async () => {
        // What the canvas does on its own is counted by the guard; anything else is the user.
        const automatic = message.type === 'markGeneratorSeed' || (message.type === 'regenerateShades' && message.live === true);
        if (!automatic) { this._autoWrites.userActed(); }
        if (message.type === 'reloadView') {
          // The same as closing the tab and opening it again, in the column it is in: a fresh
          // webview that reads everything anew. Done after this message is handled, not inside it.
          const { _extensionUri: uri } = this;
          const column = this._panel.viewColumn ?? vscode.ViewColumn.One;
          setTimeout(() => { this.dispose(); VarCanvasPanel.createOrShow(uri, column); }, 0);
        } else if (message.type === 'ready') {
          await this._pushGraph();
          // First-run gate: the webview opens the StartupModal only when no
          // source mode has been persisted yet (sidecar survives restarts).
          this._panel.webview.postMessage({
            type: 'setupState',
            sourceMode: this._sourceMode ?? null,
            stealth: this._stealth.on,
          });
        } else if (message.type === 'setTheme') {
          // Switch which themed build the canvas shows. The graph carries every
          // theme's tokens, so this is a re-read rather than a rebuild.
          this._activeTheme = message.theme as string | undefined;
          this._saveSidecar();
          await this._pushGraph();
        } else if (message.type === 'rewriteRef') {
          const { tokenFile, oldRef, newRef } = message;
          await this._rewriteRef(tokenFile as string, oldRef as string | undefined, newRef as string);
        } else if (message.type === 'renameToken') {
          const { tokenName, newValue } = message;
          // An unlinked member keeps standing on its own under its new name.
          if (this._unlinkedMembers.delete(tokenName as string)) { this._unlinkedMembers.add(newValue as string); }
          await this._renameToken(tokenName as string, newValue as string);
          await this._followSeedRename(tokenName as string, newValue as string);
        } else if (message.type === 'stageRename') {
          await this._stageRename(message.tokenName as string, message.newValue as string);
          await this._followSeedRename(message.tokenName as string, message.newValue as string);
        } else if (message.type === 'commitEdits') {
          await this._commitStage();
        } else if (message.type === 'discardEdits') {
          this._discardStage();
        } else if (message.type === 'updateTokenValue') {
          const { tokenName, newValue, selector, theme } = message;
          await this._updateTokenValue(tokenName as string, newValue as string, selector as string | undefined, theme as string | undefined);
        } else if (message.type === 'clearRef') {
          const { tokenFile, tokenName, ref } = message;
          await this._clearRef(tokenFile as string, tokenName as string, ref as string);
        } else if (message.type === 'openFile') {
          const folders = vscode.workspace.workspaceFolders;
          if (!folders) { return; }
          const absPath = path.join(folders[0].uri.fsPath, message.file as string);
          try {
            const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath));
            // Optional 1-based line (VAR-102) — clamp to the document and
            // place the cursor at its start; showTextDocument reveals it.
            const line = typeof message.line === 'number' && message.line >= 1
              ? Math.min(message.line, doc.lineCount) - 1
              : undefined;
            const selection = line !== undefined ? new vscode.Range(line, 0, line, 0) : undefined;
            await vscode.window.showTextDocument(doc, { preview: false, selection });
          } catch { /* file not found — silently ignore */ }
        } else if (message.type === 'pickFiles') {
          await this._pickFiles();
        } else if (message.type === 'setFileScope') {
          await this._setFileScope(message.scope);
        } else if (message.type === 'undo') {
          await vscode.commands.executeCommand('undo');
        } else if (message.type === 'redo') {
          await vscode.commands.executeCommand('redo');
        } else if (message.type === 'promoteToken') {
          // TOK-7: Promote (move) — store tier override, push updated graph
          this._tierOverrides.set(message.tokenName as string, message.targetLevel as number);
          await this._pushGraph();
        } else if (message.type === 'promoteWithChain') {
          // TOK-7: Promote with backward chain — insert primitive + rewrite ref
          await this._promoteWithChain(message.tokenName as string, message.newPrimitiveName as string);
        } else if (message.type === 'removeOverride') {
          // TOK-35: Remove a per-token tier override → token returns to structural level
          this._tierOverrides.delete(message.tokenName as string);
          await this._pushGraph();
        } else if (message.type === 'updateCompositeField') {
          await this._updateCompositeField(
            message.tokenName as string, message.field as string, message.value as string,
          );
        } else if (message.type === 'setTierLevels') {
          // Many overrides at once (a whole column moved or merged), one push.
          // A null level removes the override, as removeOverride does.
          for (const c of message.changes as Array<{ tokenName: string; level: number | null }>) {
            if (c.level === null) { this._tierOverrides.delete(c.tokenName); }
            else { this._tierOverrides.set(c.tokenName, c.level); }
          }
          await this._pushGraph();
        } else if (message.type === 'remapTokenType') {
          // "Remap as…" — resets the raw value to `initial` and records a
          // persistent category override so it survives reparse/reload.
          await this._remapTokenType(message.tokenName as string, message.newType);
        } else if (message.type === 'createCollection') {
          // TOK-2: Manual collection grouping
          const { id, members } = message;
          this._tflowCollections = this._tflowCollections.filter(c => c.id !== id);
          this._tflowCollections.push({ id: id as string, members: members as string[], collapsed: false });
          await this._pushGraph();
        } else if (message.type === 'setColumns') {
          // The canvas owns the columns; this only remembers them. No graph push:
          // nothing in the graph changes, and the sidecar write is not a reason to rebuild.
          this._columns = normaliseColumns(message.columns);
          this._saveSidecar();
        } else if (message.type === 'setPinnedTokens') {
          // Layout only — no graph push, like setColumns.
          this._pinnedTokens = normaliseIdList(message.tokens);
          this._saveSidecar();
        } else if (message.type === 'setActiveVariants') {
          // Layout only — no graph push, like setColumns.
          this._activeVariants = normaliseIdList(message.variants);
          this._saveSidecar();
        } else if (message.type === 'setFoldState') {
          // Layout only — no graph push, like setColumns.
          this._expandedCollections = normaliseIdList(message.expanded);
          this._collapsedComposites = normaliseIdList(message.collapsed);
          this._collapsedFileGroups = normaliseIdList(message.groups);
          this._saveSidecar();
        } else if (message.type === 'setSidebarFilesHeight') {
          // Layout only — no graph push, like setColumns.
          this._sidebarFilesHeight = normaliseSidebarFilesHeight(message.height);
          this._saveSidecar();
        } else if (message.type === 'untrackConverter') {
          // Stop tracking. A detected converter is remembered as dismissed so the
          // same reversal is not found again on the next rebuild.
          const id = message.id as string;
          const conv = this._converters.find(c => c.id === id);
          if (conv) { this._removedConverters.set(id, conv); }
          this._converters = this._converters.filter(c => c.id !== id);
          if (conv?.origin === 'detected' && !this._dismissedConverters.includes(id)) {
            this._dismissedConverters = [...this._dismissedConverters, id];
          }
          this._saveSidecar();
          await this._pushGraph();
        } else if (message.type === 'trackConverter') {
          // Undo of an untrack: the same record comes back, and a detected one
          // stops being dismissed.
          const id = message.id as string;
          this._dismissedConverters = this._dismissedConverters.filter(d => d !== id);
          const removed = this._removedConverters.get(id);
          if (removed && !this._converters.some(c => c.id === id)) {
            this._converters = [...this._converters, removed];
          }
          this._removedConverters.delete(id);
          this._saveSidecar();
          await this._pushGraph();
        } else if (message.type === 'createConverter') {
          // A converter made by hand: empty, or already joined to a set at one or
          // both ends. It is not applied — the output is left as it is until the
          // user asks for it to be rewritten.
          const ref = (raw: unknown) => normaliseConverters([{ id: 'x', kind: 'setReversal', source: raw }])[0]?.source;
          const wanted = typeof message.id === 'string' && USER_CONVERTER_ID.test(message.id) ? message.id : undefined;
          const id = wanted && !this._converters.some(c => c.id === wanted)
            ? wanted : newConverterId(this._converters.map(c => c.id));
          const result = addConverter(
            { converters: this._converters, dismissed: this._dismissedConverters }, id,
            { source: ref(message.source), target: ref(message.target) },
          );
          if (!('refused' in result) && result.changed) {
            this._converters = result.state.converters;
            this._removedConverters.delete(id);
            this._saveSidecar();
          }
          await this._pushGraph();
        } else if (message.type === 'attachConverterEnd') {
          // Dragging a set onto one of a converter's connectors (or an undo of
          // it): attach that set to that end, or clear the end when `set` is null.
          const end = message.end === 'source' || message.end === 'target' ? message.end : undefined;
          const set = message.set === null ? undefined
            : normaliseConverters([{ id: 'x', kind: 'setReversal', source: message.set }])[0]?.source;
          if (end && (message.set === null || set)) {
            const result = attachConverterEnd(
              { converters: this._converters, dismissed: this._dismissedConverters }, message.id as string, end, set,
            );
            if (!('refused' in result) && result.changed) {
              this._converters = result.state.converters;
              this._saveSidecar();
            }
          }
          await this._pushGraph();
        } else if (message.type === 'pauseConverter') {
          const id = message.id as string;
          const paused = message.paused as boolean;
          this._converters = this._converters.map(c => {
            if (c.id !== id) { return c; }
            const { paused: _old, ...rest } = c;
            return paused ? { ...rest, paused: true } : rest;
          });
          this._saveSidecar();
          // Resuming a link means the output follows the input again, so it is
          // rewritten now — otherwise the hand-edit that paused it would just
          // pause it a second time on the next rebuild.
          if (!paused) { await this._applyConverter(id, 'applied'); }
          await this._pushGraph();
        } else if (message.type === 'applyConverter') {
          await this._applyConverter(message.id as string, 'applied');
        } else if (message.type === 'ungroupCollection') {
          // Dissolve a collection back into individual tokens — view-model only,
          // the underlying var() declarations stay exactly where they are.
          const id = message.id as string;
          this._dissolvedCollections.add(id);
          this._tflowCollections = this._tflowCollections.filter(c => c.id !== id);
          await this._pushGraph();
        } else if (message.type === 'addTokensToCollection') {
          // Add one or more individual tokens to an existing collection —
          // physically moves their declarations to the end of the array's block.
          // A token unlinked from a set and added back is a member again.
          for (const n of message.tokenNames as string[]) { this._unlinkedMembers.delete(n); }
          await this._addTokensToCollection(
            message.tokenNames as string[],
            message.collectionId as string,
          );
        } else if (message.type === 'save') {
          await vscode.workspace.saveAll(false);
          this._saveSidecar(); // persist tier overrides + manual collections
        } else if (message.type === 'generateShades') {
          // The modal's prefix field holds a bare name ("color-brand"), so the
          // leading `--` has to be added here — without it the generator wrote
          // `color-brand-500: …`, which is not a custom property at all, and the
          // clash guard (which compares `--`-prefixed names) never matched.
          const prefix = normaliseTokenPrefix(message.prefix as string);
          await this._createArray(
            prefix,
            (message.tokens as Array<{ step: number | string; hex: string }>)
              .map(t => ({ name: `${prefix}-${t.step}`, value: t.hex })),
          );
          // What the set was made with is kept, so it can be regenerated as it was.
          const generator = await this._checkGenerator(message.generator, { prefix });
          if (generator && !('refusal' in generator)) { await this._recordGenerator(generator); }
        } else if (message.type === 'regenerateShades') {
          const prefix = normaliseTokenPrefix(message.prefix as string);
          const generator = await this._checkGenerator(message.generator);
          if (generator && 'refusal' in generator) {
            this._panel.webview.postMessage({ type: 'toast', severity: 'warning', message: generator.refusal, duration: 6000 });
            await this._pushGraph();
            return;
          }
          // A regeneration the canvas asked for on its own, because the seed moved.
          if (message.live === true && generator && !(await this._allowLiveGeneration(generator.target, prefix))) { return; }
          const ran = await this._regenerateShades(prefix, message.tokens as Array<{ step: number; hex: string }>);
          if (ran && generator) { await this._recordGenerator(generator); }
        } else if (message.type === 'markGeneratorSeed') {
          // VAR-33: the colour a live generator's seed has now, kept as the one its set was made
          // from. Nothing is written but the sidecar; the next change of the seed regenerates the set.
          const seedSync = normaliseSeedColour(message.seedSync);
          if (typeof message.id === 'string' && seedSync) {
            const r = markGeneratorSeed({ converters: this._converters, dismissed: this._dismissedConverters }, message.id, seedSync);
            if (r.changed) { this._converters = r.state.converters; this._saveSidecar(); }
          }
        } else if (message.type === 'createSingleToken') {
          // A shadow or font is made of parameters (composites); a typed calc(), min()… value is a CSS function.
          await this._createSingleToken(
            message.level as number | undefined,
            message.sourceRef as string | undefined,
            message.kind as 'shadow' | 'font' | 'string' | undefined,
            message.targetPath as string | undefined,
            message.pinLevel as number | undefined,
            message.name as string | undefined,
            message.value as string | undefined,
            message.file as string | undefined,
          );
        } else if (message.type === 'createBridgeToken') {
          await this._createBridgeToken(
            message.name as string, message.source as string, message.target as string,
            message.file as string, message.pinLevel as number | undefined,
          );
        } else if (message.type === 'generateSpacingSet') {
          const prefix = normaliseTokenPrefix(message.prefix as string);
          await this._createArray(
            prefix,
            (message.tokens as Array<{ step: number | string; value: string }>)
              .map(t => ({ name: `${prefix}-${t.step}`, value: t.value })),
          );
        } else if (message.type === 'regenerateSpacingSet') {
          await this._regenerateSpacingSet(
            normaliseTokenPrefix(message.prefix as string),
            message.tokens as Array<{ step: number; value: string }>,
          );
        } else if (message.type === 'renameArray') {
          await this._renameArrayKeepingConverters(message.prefix as string, message.newPrefix as string);
        } else if (message.type === 'moveTokens') {
          await this._moveTokens(message);
        } else if (message.type === 'createDesignSystem') {
          await this._createDesignSystem(
            message.name as string,
            message.fileName as string | undefined,
          );
        } else if (message.type === 'setStealthMode') {
          await this._setStealth(message.on === true);
        } else if (message.type === 'setSourceOfTruth') {
          // Workflow mode from the StartupModal ('css' | 'json' | 'scratch').
          // This is the switch the whole reader/writer split hangs off, so a
          // change to it has to re-read the graph from the other source.
          this._sourceMode = message.source as string | undefined;
          this._activeTheme = undefined;
          this._lastGoodGraph = undefined;
          this._builds = undefined;
          this._saveSidecar();
          await this._pushGraph();
        } else if (message.type === 'deleteToken') {
          await this._deleteToken(message.tokenName as string);
        } else if (message.type === 'restoreToken') {
          await this._restoreToken(
            message.tokenName as string,
            message.value as string,
            message.file as string,
            message.anchorName as string | undefined,
          );
        } else if (message.type === 'createTokenSet') {
          // Column-aware generators (M3 scheme, base roles, button/card sets)
          await this._createArray(message.label as string, message.decls as NewDecl[]);
        } else if (message.type === 'deleteArray') {
          await this._deleteArray(message.tokenNames as string[]);
        } else if (message.type === 'deleteSetMember') {
          await this._deleteSetMember(message.tokenName as string, message.opId as string);
        } else if (message.type === 'unlinkSetMember') {
          await this._unlinkSetMember(message.tokenName as string, message.collectionId as string, message.opId as string);
        } else if (message.type === 'revertFileOp') {
          await this._revertFileOp(message.opId as string, message.direction === 'redo' ? 'redo' : 'undo');
        } else if (message.type === 'duplicateToken') {
          await this._duplicateToken(message.tokenName as string, message.newName as string);
        } else if (message.type === 'restoreTokens') {
          await this._restoreTokens(
            message.decls as NewDecl[],
            message.file as string,
            message.anchorName as string | undefined,
          );
        }
          })
          .catch(err => console.error('varcanvas: message handler failed', err));
      },
      null,
      this._disposables
    );

    // E1.6 — re-parse and push an updated graph whenever a source file changes.
    // Watches JSON as well as CSS: in JSON mode the token files are the source
    // of truth, and an external edit to one has to reach the canvas.
    const refresh = (uri: vscode.Uri) => {
      // A changed Style Dictionary config can redefine the builds themselves —
      // new globs, a new theme — so the discovery cache has to go with it.
      if (SD_CONFIG_NAMES.includes(path.basename(uri.fsPath))) { this._builds = undefined; }
      // The sidecar is our own file: it is read once at start-up, and rebuilding
      // the graph because we just wrote it (an SD compile, in JSON mode) tells
      // the canvas nothing new.
      if (SIDECAR_NAMES.includes(path.basename(uri.fsPath))) { return; }
      this._queueRefresh();
    };
    for (const glob of ['**/*.css', '**/*.json', '**/*.{mjs,cjs}']) {
      const watcher = vscode.workspace.createFileSystemWatcher(glob, false, false, false);
      watcher.onDidChange(refresh, null, this._disposables);
      watcher.onDidCreate(refresh, null, this._disposables);
      watcher.onDidDelete(refresh, null, this._disposables);
      this._disposables.push(watcher);
    }

    // Settings are the escape hatch when the config scan gets it wrong; a change
    // to them must not need a window reload to take effect.
    this._disposables.push(
      vscode.workspace.onDidChangeConfiguration(event => {
        if (!event.affectsConfiguration('varcanvas.tokens') && !event.affectsConfiguration('tokenator.tokens')) { return; }
        this._builds = undefined;
        this._lastGoodGraph = undefined;
        this._queueRefresh();
      }),
    );
  }

  /**
   * VAR-75 — "+" in the FilesManager: pick files or folders with VS Code's own
   * dialog and hand back the workspace-relative parse candidates. Nothing is
   * persisted here; the modal stages the picks until the user hits Submit. A
   * folder is expanded now, to the files it holds today.
   */
  private async _pickFiles(): Promise<void> {
    const wsRoot = this._getWorkspaceRoot();
    if (!wsRoot) { return; }
    const mode: ScopeMode = this._isJsonMode() ? 'json' : 'css';

    const picked = await vscode.window.showOpenDialog({
      canSelectMany:    true,
      canSelectFiles:   true,
      canSelectFolders: true,
      defaultUri:       vscode.Uri.file(wsRoot),
      openLabel:        'Add to parse set',
      filters:          mode === 'json' ? { 'Design tokens': ['json'] } : { 'Stylesheets': ['css'] },
    });
    if (!picked || picked.length === 0) { return; }

    const files = new Set<string>();
    let outside = 0;
    let incompatible = 0;
    for (const uri of picked) {
      const rel = toWorkspaceRelative(uri.fsPath, wsRoot);
      if (!isWorkspaceRelative(rel)) { outside++; continue; }
      const stat = await vscode.workspace.fs.stat(uri);
      if (stat.type & vscode.FileType.Directory) {
        const found = await vscode.workspace.findFiles(
          new vscode.RelativePattern(uri, `**/*.${mode}`),
          '**/node_modules/**',
        );
        for (const f of found) { files.add(toWorkspaceRelative(f.fsPath, wsRoot)); }
      } else if (isCompatibleFile(rel, mode)) {
        files.add(rel);
      } else {
        incompatible++;
      }
    }

    const skipped = outside + incompatible;
    if (skipped > 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'warning',
        message: `${skipped} selection${skipped === 1 ? ' was' : 's were'} skipped — only .${mode} files inside the workspace can be added.`,
        duration: 6000,
      });
    }
    this._panel.webview.postMessage({ type: 'filesPicked', files: [...files] });
  }

  /** VAR-75 — apply the FilesManager's Submit: persist the scope and re-read the graph under it. */
  private async _setFileScope(raw: unknown): Promise<void> {
    this._fileScope = normaliseScope(raw);
    this._saveSidecar();
    // A scope that leaves nothing to parse must show an empty canvas, not fall
    // back to the last graph that had tokens in it.
    this._lastGoodGraph = undefined;
    await this._pushGraph();
  }

  // E1.5 — rewrite a var() reference in a CSS file after edge reconnection.
  // TOK-34: routes through EditStage so the rewrite participates in the same
  // batching / Undo-atomicity as promote-chain and staged-rename operations.
  private async _rewriteRef(
    tokenFile: string,
    oldRef: string | undefined,
    newRef: string,
  ): Promise<void> {
    const wsRoot = this._getWorkspaceRoot();
    if (!wsRoot) { return; }
    await stageRewriteRef(this._stage, wsRoot, tokenFile, oldRef, newRef);
    await this._commitStage();
  }

  private _getWorkspaceRoot(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  /** True when DTCG JSON is the source of truth and CSS is a build artifact. */
  private _isJsonMode(): boolean {
    return this._sourceMode === 'json';
  }

  /**
   * Read the graph from whichever source this workspace declared.
   *
   * A build that fails outright (bad glob, unresolvable alias) returns no
   * tokens; rather than blank the canvas, the previous good graph is served
   * with the diagnostics attached so the user can see what went wrong.
   */
  private async _graph(): Promise<TokenGraph> {
    if (this._isJsonMode() && !this._builds) {
      const wsRoot = this._getWorkspaceRoot();
      if (wsRoot) { this._builds = await discoverBuilds(wsRoot); }
    }
    const graph = this._withSavedFileOrder(
      await buildTokenGraph(this._sourceMode, this._activeTheme, this._builds, this._fileScope, this._sourceOfTruth),
    );
    if (graph.tokens.length === 0 && this._lastGoodGraph) {
      return { ...this._lastGoodGraph, diagnostics: graph.diagnostics };
    }
    if (graph.tokens.length > 0) { this._lastGoodGraph = graph; }
    this._rememberFileOrder(graph);
    return graph;
  }

  /**
   * VAR-172: keep the derived cascade order in the sidecar.
   *
   * Only written when it actually changes — a graph is rebuilt on every file
   * save, and rewriting the sidecar each time would churn the user's git
   * history for nothing. A derived order never overwrites one the user set by
   * hand; that case is reconciled when group dragging lands.
   */
  /** Let the saved file order stand where nothing could be derived (see `keepSavedOrder`). */
  private _withSavedFileOrder(graph: TokenGraph): TokenGraph {
    if (!graph.fileOrder || this._fileOrder.length === 0) { return graph; }
    const kept = keepSavedOrder({ fileOrder: graph.fileOrder, method: graph.fileOrderMethod ?? 'unknown' }, this._fileOrder);
    return kept.fileOrder === graph.fileOrder ? graph : { ...graph, files: kept.fileOrder, fileOrder: kept.fileOrder };
  }

  private _rememberFileOrder(graph: TokenGraph): void {
    const order = graph.fileOrder;
    if (!order || order.length === 0) { return; }
    if (this._fileOrderMethod === 'user') { return; }

    const method = graph.fileOrderMethod ?? 'unknown';
    const same = method === this._fileOrderMethod
      && order.length === this._fileOrder.length
      && order.every((f, i) => f === this._fileOrder[i]);
    if (same) { return; }

    this._fileOrder       = order;
    this._fileOrderMethod = method;
    this._saveSidecar();
  }

  /** Every graph the webview receives goes through here, so each token carries its source position (VAR-191). */
  private _postGraph(graph: TokenGraph): void {
    this._panel.webview.postMessage({ type: 'tokenGraph', data: { ...withSourcePositions(graph), fileRevs: fileRevsOf(graph.tokens) } });
  }

  /**
   * Send the current graph to the webview, surfacing any reader diagnostics as
   * a warning toast. A misdetected transform pipeline or a bad glob is otherwise
   * invisible: the canvas just looks wrong.
   */
  private async _pushGraph(): Promise<void> {
    const graph = this._applyOverrides(await this._graph());
    this._postGraph(graph);
    for (const message of graph.diagnostics ?? []) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'warning', message, duration: 10000,
      });
    }
  }

  /** Tell the webview a write it asked for is not available in this mode. */
  private _refuse(action: string): void {
    this._panel.webview.postMessage({
      type: 'toast', severity: 'error',
      message: `${action} is not supported when JSON is the source of truth. ` +
               `Edit the token JSON directly, or switch the source in Setup.`,
      duration: 7000,
    });
  }

  // ── JSON write-back helpers ───────────────────────────────────────────────

  /**
   * Locate a token's JSON provenance in an already-built graph.
   *
   * Falls back across themes so an edit made while viewing one theme still finds
   * a token declared only in another.
   */
  private _jsonTokenIn(graph: TokenGraph, name: string, theme?: string): JsonTokenEntry | undefined {
    const candidates = graph.tokens.filter(
      (t): t is JsonTokenEntry => t.name === name && Array.isArray(t.jsonPath),
    );
    const wanted = theme ?? this._activeTheme;
    return candidates.find(t => t.theme === wanted) ?? candidates[0];
  }

  /**
   * Convenience single-token lookup. Prefer `_jsonTokenIn` inside a loop:
   * building the graph runs Style Dictionary over every source file, so doing
   * it once per token turns a multi-token delete into N full compiles.
   */
  private async _jsonToken(name: string, theme?: string): Promise<JsonTokenEntry | undefined> {
    return this._jsonTokenIn(await this._graph(), name, theme);
  }

  /** Apply a text transform to a JSON file through the staging overlay. */
  private async _stageJsonEdit(
    relFile: string,
    transform: (text: string) => string,
  ): Promise<boolean> {
    const absPath = this._resolveFile(relFile);
    if (!absPath) {
      vscode.window.showErrorMessage(`var(anvas: could not resolve file "${relFile}"`);
      return false;
    }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return false; }
    const updated = transform(text);
    if (updated === text) { return false; }
    this._stage.put(absPath, updated);
    return true;
  }

  /** Every JSON file the current build set reads, for workspace-wide rewrites. */
  private async _jsonFiles(): Promise<string[]> {
    return (await this._graph()).files.filter(f => f.endsWith('.json'));
  }

  /**
   * JSON counterpart of _renameToken: rename the leaf key at the token's DTCG
   * path, then repoint `{alias}` references across every token file — aliases
   * cross files freely, so a same-file rewrite would leave dangling references
   * in the theme and component files.
   */
  private async _renameTokenJson(oldName: string, newName: string): Promise<void> {
    const token = await this._jsonToken(oldName);
    if (!token) { return; }

    const graph = await this._graph();
    if (graph.tokens.some(t => t.name === newName && t.theme === token.theme)) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `Rename blocked — ${newName} already exists.`,
        duration: 6000,
      });
      return;
    }

    const newKey  = leafKeyFor(oldName, newName, token.jsonPath);
    const oldPath = token.jsonPath.join('.');
    const newPath = [...token.jsonPath.slice(0, -1), newKey].join('.');

    await this._stageJsonEdit(token.jsonFile, text => renameKey(text, token.jsonPath, newKey));
    for (const relFile of await this._jsonFiles()) {
      if (relFile === token.jsonFile) { continue; }
      await this._stageJsonEdit(relFile, text => rewriteAliases(text, oldPath, newPath));
    }
    await this._commitStage();
  }

  // E2.1 — rename a CSS custom property declaration and propagate the new
  // name to every file that references the old name via var().
  //
  // Provenance guarantee (TOK-12): each write targets the file the token or
  // referencing token came from — never a generated path, never a file move.
  // All file changes are batched into a single WorkspaceEdit (one Undo step).
  private async _renameToken(oldName: string, newName: string): Promise<void> {
    if (this._isJsonMode()) { return this._renameTokenJson(oldName, newName); }
    const graph = await this._graph();
    const token = graph.tokens.find(t => t.name === oldName);
    if (!token) { return; }

    const escapedOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const varRe      = new RegExp(`var\\(\\s*${escapedOld}\\s*\\)`, 'g');
    const batchEdit  = new vscode.WorkspaceEdit();

    // ── Step 1: declaration file ────────────────────────────────────────
    const declPath = this._resolveFile(token.file);
    if (!declPath) {
      vscode.window.showErrorMessage(`var(anvas: could not resolve "${token.file}"`);
      return;
    }
    let declDoc: vscode.TextDocument;
    try { declDoc = await vscode.workspace.openTextDocument(vscode.Uri.file(declPath)); } catch { return; }
    const declText    = declDoc.getText();
    const declUpdated = renameDeclInText(declText, oldName, newName);
    if (declUpdated !== declText) {
      batchEdit.replace(
        vscode.Uri.file(declPath),
        new vscode.Range(declDoc.positionAt(0), declDoc.positionAt(declText.length)),
        declUpdated,
      );
    }

    // ── Step 2: all other files that reference the old name ─────────────
    const otherFiles = new Set(
      graph.tokens
        .filter(t => t.file !== token.file && t.refs.includes(oldName))
        .map(t => t.file)
    );
    let updatedFileCount = declUpdated !== declText ? 1 : 0;
    const totalRefCount  = graph.tokens.filter(t => t.refs.includes(oldName)).length;

    for (const relFile of otherFiles) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      let doc: vscode.TextDocument;
      try { doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath)); } catch { continue; }
      const src     = doc.getText();
      const updated = src.replace(varRe, `var(${newName})`);
      if (updated === src) { continue; }
      batchEdit.replace(
        vscode.Uri.file(absPath),
        new vscode.Range(doc.positionAt(0), doc.positionAt(src.length)),
        updated,
      );
      updatedFileCount++;
    }

    // Apply all file changes as a single atomic WorkspaceEdit (one Undo step)
    if (batchEdit.size > 0) {
      await vscode.workspace.applyEdit(batchEdit);
    }

    // ── Step 3: orphan report (TOK-19) ──────────────────────────────────
    const fileWord = updatedFileCount === 1 ? 'file' : 'files';
    const refWord  = totalRefCount    === 1 ? 'reference' : 'references';
    const message  = totalRefCount > 0
      ? `Renamed to ${newName}. Updated ${totalRefCount} ${refWord} across ${updatedFileCount} CSS ${fileWord}. Non-CSS consumers (JS/TS/SCSS) were not updated.`
      : `Renamed to ${newName}. No var() references found in loaded CSS files.`;

    this._panel.webview.postMessage({ type: 'toast', severity: 'info', message, duration: 7000 });
  }

  // TOK-19 enabler: stage a rename in memory without writing to disk.
  // Reads from the overlay so chained renames see each other without a disk
  // rebuild. Call _commitStage() to apply everything as one WorkspaceEdit.
  private async _stageRename(oldName: string, newName: string): Promise<void> {
    const graph = this._stage.isEmpty
      ? await this._graph()
      : await this._buildGraphWithStage();
    const token = graph.tokens.find(t => t.name === oldName);
    if (!token) { return; }

    const escapedOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const varRe      = new RegExp(`var\\(\\s*${escapedOld}\\s*\\)`, 'g');

    // Decl file
    const declPath = this._resolveFile(token.file);
    if (!declPath) { return; }
    const declText = await this._getCurrentText(declPath);
    if (declText === null) { return; }
    const declUpdated = renameDeclInText(declText, oldName, newName);
    if (declUpdated !== declText) { this._stage.put(declPath, declUpdated); }

    // Other referencing files
    const otherFiles = new Set(
      graph.tokens
        .filter(t => t.file !== token.file && t.refs.includes(oldName))
        .map(t => t.file)
    );
    for (const relFile of otherFiles) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      const src = await this._getCurrentText(absPath);
      if (src === null) { continue; }
      const updated = src.replace(varRe, `var(${newName})`);
      if (updated !== src) { this._stage.put(absPath, updated); }
    }
  }

  // Apply all staged edits as one WorkspaceEdit (one Undo step), then push
  // an updated graph to the webview so it reflects the committed state.
  private async _commitStage(): Promise<void> {
    if (this._stage.isEmpty) { return; }

    // In CSS mode the graph is parsed from text we already hold, so it can be
    // rebuilt from the overlay before the edit lands. In JSON mode the parser is
    // Style Dictionary, which reads files itself and cannot see an in-memory
    // overlay — so there the edit is applied and saved first, and the graph is
    // read back afterwards. Saving is also what makes the change real for the
    // project's own `style-dictionary build`.
    const jsonMode = this._isJsonMode();
    const updatedGraph = jsonMode
      ? undefined
      : this._applyOverrides(await this._buildGraphWithStage());

    const edit = new vscode.WorkspaceEdit();
    const touched: vscode.Uri[] = [];
    for (const [absPath, newText] of this._stage.entries()) {
      const uri = vscode.Uri.file(absPath);
      try {
        const doc  = await vscode.workspace.openTextDocument(uri);
        const full = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
        edit.replace(uri, full, newText);
        touched.push(uri);
      } catch { continue; }
    }
    this._stage.discard();
    if (edit.size > 0) {
      await vscode.workspace.applyEdit(edit);
      if (jsonMode) {
        for (const uri of touched) {
          try { await (await vscode.workspace.openTextDocument(uri)).save(); } catch { /* keep going */ }
        }
      }
    }

    const graph = updatedGraph ?? this._applyOverrides(await this._graph());
    this._postGraph(graph);
  }

  // Discard all staged edits without writing anything; notify the webview.
  private _discardStage(): void {
    this._stage.discard();
    this._panel.webview.postMessage({ type: 'stageDiscarded' });
  }

  // E2.1 — update the raw value of a CSS custom property
  /**
   * `selector` names the declaration to write when the card stands for one other
   * than the token's own row — the dark value of a token the Variants filter is
   * showing in its dark scheme (VAR-202). Without it, the row's declaration. A JSON
   * project has no selectors: `theme` names the build whose declaration is written.
   */
  private async _updateTokenValue(tokenName: string, newValue: string, selector?: string, theme?: string): Promise<void> {
    if (this._isJsonMode()) { return this._updateTokenValueJson(tokenName, newValue, theme); }
    const graph = await this._graph();
    const row = graph.tokens.find(t => t.name === tokenName);
    if (!row) { return; }
    const variant = selector !== undefined && selector !== row.selector
      ? row.otherDecls?.find(d => d.selector === selector)
      : undefined;
    const token = variant ? { ...row, file: variant.file, selector: variant.selector } : row;
    const absPath = this._resolveFile(token.file);
    if (!absPath) { vscode.window.showErrorMessage(`var(anvas: could not resolve file "${token.file}"`); return; }
    let doc: vscode.TextDocument;
    try { doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath)); } catch { return; }

    // VAR-168: scope-confined. This used to be a global regex over the whole
    // file, so editing `--surface-app` rewrote its `:root` declaration AND the
    // one inside `[data-theme="dark"]` — the dark value was destroyed by an
    // edit the user made to the light one. The card stands for one
    // declaration, so exactly one declaration changes.
    const text  = doc.getText();
    const value = new Map([[tokenName, newValue]]);

    // Scope-confined write. If it matches nothing — a declaration sharing its
    // line with the selector, which the line-oriented scanner cannot see —
    // fall back to the unscoped write, but ONLY for a token with a single
    // declaration, where there is no other theme's value to damage.
    let newText = setDeclValues(text, value, token.selector);
    if (newText === text && (token.otherDecls?.length ?? 0) === 0) {
      newText = setDeclValues(text, value);
    }

    if (newText === text) { return; }
    const edit = new vscode.WorkspaceEdit();
    edit.replace(vscode.Uri.file(absPath), new vscode.Range(doc.positionAt(0), doc.positionAt(text.length)), newText);
    await vscode.workspace.applyEdit(edit);
  }

  // "Remap as…" — override a token's inferred category, to any category a token can be
  // in (lib/remap.ts). The value is kept when it is already valid for the new category,
  // and otherwise reset to one that is, so a stale value of the old type doesn't linger.
  // The override is recorded so it sticks across reparses instead of being silently
  // re-inferred from name/value — and so a type CSS cannot express (a boolean) survives
  // at all, and TOK-36's cross-type connection check compares the new type.
  private async _remapTokenType(tokenName: string, rawCategory: unknown): Promise<void> {
    const category = normaliseRemapCategory(rawCategory);
    if (!category) { return; }
    if (this._isJsonMode()) { await this._remapTokenTypeJson(tokenName, category); }
    else {
      const row = (await this._graph()).tokens.find(t => t.name === tokenName);
      if (row && !valueFitsCategory(category, tokenName, row.rawValue)) {
        await this._updateTokenValue(tokenName, remapSpec(category).reset);
      }
    }
    this._typeOverrides.set(tokenName, category);
    this._saveSidecar();
    const graph = this._applyOverrides(await this._graph());
    this._postGraph(graph);
  }

  /**
   * JSON counterpart of the value reset in {@link _remapTokenType}: the token's
   * `$type` moves with the category, and its `$value` is replaced by one that
   * is valid for it. The sidecar override alone leaves the file's `$type`, which
   * is what Style Dictionary transforms the value by.
   */
  private async _remapTokenTypeJson(tokenName: string, category: RemapCategory): Promise<void> {
    const token = this._jsonTokenIn(await this._graph(), tokenName);
    if (!token) { return; }
    const { dtcgType } = remapSpec(category);
    const keep = valueFitsCategory(category, tokenName, token.rawValue);
    const value = remapJsonValue(category);
    const changed = await this._stageJsonEdit(token.jsonFile, text => {
      const typed = setTokenType(text, token.jsonPath, dtcgType);
      return keep ? typed : setTokenValue(typed, token.jsonPath, value);
    });
    if (changed) { await this._commitStage(); }
  }

  /**
   * JSON counterpart of _updateTokenValue: rewrite the token's `$value` at its
   * DTCG path. A `var(--other)` value from the canvas is translated back into a
   * `{other.path}` alias, since that is what Style Dictionary resolves.
   *
   * Only the `$value` range is replaced — the rest of the file is byte-identical.
   */
  private async _updateTokenValueJson(tokenName: string, newValue: string, theme?: string): Promise<void> {
    const graph = await this._graph();
    const token = this._jsonTokenIn(graph, tokenName, theme);
    if (!token) { return; }
    if (token.editable === false) {
      this._refuse(`Editing the composite value of ${tokenName}`);
      return;
    }

    const refMatch  = /^var\(\s*(--[\w-]+)\s*\)$/.exec(newValue.trim());
    const aliasPath = refMatch ? this._jsonTokenIn(graph, refMatch[1])?.jsonPath : undefined;

    // Composites are written back as their DTCG objects, every var()
    // parameter as a {group.token} alias: shadows (VAR-160) and typography
    // (VAR-159), whose style goes to $extensions and whose letter-spacing —
    // absent from the CSS shorthand — is carried over from the file.
    const alias = (name: string) => {
      const path = this._jsonTokenIn(graph, name)?.jsonPath;
      return path ? `{${path.join('.')}}` : undefined;
    };
    const layers = token.dtcgType === 'shadow' ? parseShadow(newValue) : null;
    const font   = token.dtcgType === 'typography' ? parseFont(newValue) : null;
    const value  = layers ? shadowToDtcg(layers, alias)
      : font ? fontToDtcg(font, alias, token.compositeFields?.letterSpacing)
      : coerceJsonValue(newValue, token.dtcgType);

    const changed = await this._stageJsonEdit(token.jsonFile, text => {
      if (aliasPath) { return setTokenAlias(text, token.jsonPath, aliasPath); }
      const out = setTokenValue(text, token.jsonPath, value);
      return font ? setTokenExtension(out, token.jsonPath, 'fontStyle', font.fontStyle) : out;
    });
    if (changed) { await this._commitStage(); }
  }

  /**
   * One composite field the token's CSS value can't express — a typography
   * token's letterSpacing (VAR-159). JSON only: in CSS the field doesn't exist.
   */
  private async _updateCompositeField(tokenName: string, field: string, newValue: string): Promise<void> {
    if (!this._isJsonMode() || field !== 'letterSpacing') { return; }
    const graph = await this._graph();
    const token = this._jsonTokenIn(graph, tokenName);
    const font  = token?.dtcgType === 'typography' ? parseFont(token.rawValue) : null;
    if (!token || !font) { return; }
    const alias = (name: string) => {
      const path = this._jsonTokenIn(graph, name)?.jsonPath;
      return path ? `{${path.join('.')}}` : undefined;
    };
    const changed = await this._stageJsonEdit(token.jsonFile, text =>
      setTokenValue(text, token.jsonPath, fontToDtcg(font, alias, newValue.trim() || undefined)),
    );
    if (changed) { await this._commitStage(); }
  }

  // E2.6 — sever a var() connection; replace with a type-safe default
  private async _clearRef(tokenFile: string, tokenName: string, ref: string): Promise<void> {
    if (this._isJsonMode()) { return this._clearRefJson(tokenName, ref); }
    const absPath = this._resolveFile(tokenFile);
    if (!absPath) { vscode.window.showErrorMessage(`var(anvas: could not resolve file "${tokenFile}"`); return; }
    let doc: vscode.TextDocument;
    try { doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath)); } catch { return; }

    const defaultVal  = defaultValueFor(tokenName);
    const text        = doc.getText();
    const escapedRef  = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern     = new RegExp(`var\\(\\s*${escapedRef}\\s*\\)`, 'g');
    const newText     = text.replace(pattern, defaultVal);

    if (newText === text) { return; }
    const edit = new vscode.WorkspaceEdit();
    edit.replace(vscode.Uri.file(absPath), new vscode.Range(doc.positionAt(0), doc.positionAt(text.length)), newText);
    await vscode.workspace.applyEdit(edit);
  }

  /** JSON counterpart of _clearRef: swap one alias for a type-safe literal. */
  private async _clearRefJson(tokenName: string, ref: string): Promise<void> {
    const graph = await this._graph();
    const token = this._jsonTokenIn(graph, tokenName);
    if (!token) { return; }
    const aliasPath = this._jsonTokenIn(graph, ref)?.jsonPath;
    if (!aliasPath) { return; }

    const changed = await this._stageJsonEdit(token.jsonFile, text =>
      clearAlias(text, token.jsonPath, aliasPath.join('.'), defaultValueFor(tokenName)),
    );
    if (changed) { await this._commitStage(); }
  }

  // ── TOK-7/TOK-2: overlay application ──────────────────────────────────────

  /**
   * Apply in-memory tier overrides, type overrides, and manual collections to
   * a graph snapshot before sending it to the webview. Does not mutate the input.
   *
   * TOK-35: merges DTCG-sourced overrides (graph.tierOverrides, base layer) with
   *         panel overrides (this._tierOverrides, wins on conflict).
   * TOK-10: falls back to DTCG-sourced tflowCollections when no panel collections
   *         are set, so groups survive export → import without a sidecar.
   */
  /** The graph as the webview sees it: overrides applied, plus the file scope it was built under. */
  private _applyOverrides(graph: TokenGraph): TokenGraph {
    const overridden = this._applyGraphOverrides(graph);
    const applied = this._unlinkedMembers.size > 0
      ? { ...overridden, collections: withoutUnlinked(overridden.collections, this._unlinkedMembers) }
      : overridden;
    return {
      ...applied, fileScope: this._fileScope, ...this._converterFields(applied),
      ...(this._columns.length > 0 ? { columns: this._columns } : {}),
      ...(this._sidebarFilesHeight !== undefined ? { sidebarFilesHeight: this._sidebarFilesHeight } : {}),
      ...foldStateFields({ expanded: this._expandedCollections, collapsed: this._collapsedComposites, groups: this._collapsedFileGroups }),
      ...(this._activeVariants.length > 0 ? { activeVariants: this._activeVariants } : {}),
      ...(this._pinnedTokens.length > 0 ? { pinnedTokens: this._pinnedTokens } : {}),
    };
  }

  /**
   * VAR-166: the converters between this graph's sets, judged against what the
   * files hold right now.
   *
   * Also folds the graph into the sidecar — a newly found reversal is recorded,
   * a link whose output was hand-edited is paused — but writes only when
   * something changed, since a graph is rebuilt on every file save.
   */
  private _converterFields(graph: TokenGraph): { converters?: ConverterView[] } {
    const cards = graph.collections;
    if (cards.length === 0 && this._converters.length === 0) { return {}; }
    const ctx = buildCompareCtx([...graph.tokens, ...cards.flatMap(c => c.tokens)], oklabDistance);
    const { state, changed } = syncConverters(
      { converters: this._converters, dismissed: this._dismissedConverters }, cards, ctx,
    );
    if (changed) {
      this._converters = state.converters;
      this._saveSidecar();
    }
    const looped = loopedConverters(this._converters, cards, graph.tokens);
    const converters = viewConverters(this._converters, cards, ctx, looped);
    // A live converter whose input moved is brought up to date — afterwards,
    // not inside the push that found it. Not one on a loop: its own output moves its input.
    const stale = this._converters.some(c => {
      if (!c.live || c.paused || c.sync === undefined || looped.has(c.id)) { return false; }
      const ev = evaluateConverter(c, cards, ctx);
      return ev.status === 'drifted' && ev.cause === 'input';
    });
    if (stale && !this._reconciling && !this._reconcileQueued) {
      this._reconcileQueued = true;
      this._enqueue(() => this._reconcileConverters());
    }
    return converters.length > 0 ? { converters } : {};
  }

  /**
   * VAR-33: what a colour set was generated with, as the generator modal (or a
   * seed token dropped on the set with ⌥) sent it. Both ends are checked here,
   * not only in the webview, since the sidecar is written from this. Returns
   * undefined when the message carries no generator, and a `refusal` when the
   * set must not be generated from this seed — checked before anything is
   * written, so a refused regeneration changes no file.
   */
  private async _checkGenerator(raw: unknown, fallback?: SetRef): Promise<CheckedGenerator | { refusal: string } | undefined> {
    if (typeof raw !== 'object' || raw === null) { return undefined; }
    const g = raw as Record<string, unknown>;
    let target = normaliseRef(g.target) ?? fallback;
    if (!target) { return undefined; }
    // A set just generated is only known by its prefix. Where its card is declared per scope or theme
    // (JSON projects, themed CSS), a bare prefix matches none of them, so the record would never find
    // its set: name the card the set landed on, the default one when there are several.
    if (!g.target) {
      const cards = this._applyGraphOverrides(await this._graph()).collections.filter(c => c.prefix === target!.prefix);
      const card = cards.find(c => !c.theme) ?? cards[0];
      if (card) { target = refOfCard(card); }
    }
    const seedColour = normaliseSeedColour(g.seedColour);
    let seed: string | undefined;
    let members: string[] = [];
    if (typeof g.seed === 'string') {
      const graph = this._applyGraphOverrides(await this._graph());
      const token = [...graph.tokens, ...graph.collections.flatMap(c => c.tokens)].find(t => t.name === g.seed);
      const card = findCard(graph.collections, target);
      if (!token || token.type !== 'color') { return { refusal: generatorRefusal.notColour }; }
      if (card && card.type !== 'color') { return { refusal: generatorRefusal.setNotColour }; }
      if (card?.tokens.some(t => t.name === token.name)) { return { refusal: generatorRefusal.seedInSet }; }
      seed = token.name;
      members = card?.tokens.map(t => t.name) ?? [];
    }
    return {
      ...(typeof g.id === 'string' && USER_CONVERTER_ID.test(g.id) ? { id: g.id } : {}),
      target, ...(seed ? { seed } : {}), ...(seedColour ? { seedColour } : {}),
      ...(seed && normaliseSeedColour(g.seedSync) ? { seedSync: normaliseSeedColour(g.seedSync) } : {}),
      params: normaliseGeneratorParams(g.params), takeOver: g.takeOver === true, members,
    };
  }

  /** Save what `_checkGenerator` accepted: a new generator, or the update of the set's own. */
  private async _recordGenerator(g: CheckedGenerator): Promise<void> {
    const id = g.id && !this._converters.some(c => c.id === g.id) ? g.id : newConverterId(this._converters.map(c => c.id));
    const result = upsertGenerator(
      { converters: this._converters, dismissed: this._dismissedConverters }, id,
      { target: g.target, ...(g.seed ? { seed: g.seed } : {}), ...(g.seedColour ? { seedColour: g.seedColour } : {}), ...(g.seedSync ? { seedSync: g.seedSync } : {}) },
      g.params, { targetMembers: g.members, takeOver: g.takeOver },
    );
    if (!('refused' in result) && result.changed) {
      this._converters = result.state.converters;
      this._removedConverters.delete(id);
      this._saveSidecar();
    }
    await this._pushGraph();
  }

  /** A seed token was renamed: the generators that read it follow, as a renamed set's converters do. */
  private async _followSeedRename(from: string, to: string): Promise<void> {
    const renamed = renameSeedRefs({ converters: this._converters, dismissed: this._dismissedConverters }, from, to);
    if (!renamed.changed) { return; }
    this._converters = renamed.state.converters;
    this._saveSidecar();
    await this._pushGraph();
  }

  /**
   * VAR-166: write a Set Reversal into its output set. One WorkspaceEdit, so one
   * Undo step; CSS stays unsaved like every other canvas edit. Returns whether
   * the output now matches (nothing refused, nothing unseen).
   */
  private async _applyConverter(id: string, how: 'applied' | 'updated'): Promise<boolean> {
    const conv = this._converters.find(c => c.id === id);
    if (!conv) { return false; }
    // A colour-ramp generator records its link; it does not write the set yet.
    if (isGenerator(conv)) { return false; }
    const graph = this._applyGraphOverrides(await this._graph());
    const cards = graph.collections;
    const source = conv.source ? findCard(cards, conv.source) : undefined;
    const target = conv.target ? findCard(cards, conv.target) : undefined;
    const say = (severity: 'success' | 'info' | 'warning' | 'error', message: string) =>
      this._panel.webview.postMessage({ type: 'toast', severity, message, duration: severity === 'success' ? 5000 : 8000 });
    if (!conv.source || !conv.target) {
      say('info', 'Attach a set to this Set Reversal\u2019s input and output first.');
      return false;
    }
    if (!source || !target) {
      say('warning', `Set Reversal can't find ${!source ? 'its input' : 'its output'} set any more.`);
      return false;
    }
    // On a loop the values are copied: aliases all the way round a ring leave no value anywhere.
    const literalOf = loopedConverters(this._converters, cards, graph.tokens).has(conv.id)
      ? literalResolver(buildCompareCtx([...graph.tokens, ...cards.flatMap(c => c.tokens)]))
      : undefined;
    if (this._isJsonMode()) { return this._applyConverterJson(source, target, how, say, literalOf); }

    const texts = new Map<string, string>();
    for (const file of new Set([target.file, ...target.tokens.map(t => t.file)])) {
      const abs = this._resolveFile(file);
      const text = abs ? await this._getCurrentText(abs) : null;
      if (text !== null) { texts.set(file, text); }
    }
    const plan = planReversalCss(setViewOf(source), {
      prefix: target.prefix, scope: target.scope, file: target.file, tokens: target.tokens,
    }, file => texts.get(file), literalOf);

    for (const [file, text] of plan.files) {
      const abs = this._resolveFile(file);
      if (abs) { this._stage.put(abs, text); }
    }
    if (plan.files.size > 0) { await this._commitStage(); }

    const report = describeReversal(plan, target.label, how);
    say(report.severity, report.message);
    return !plan.refused && plan.notFound.length === 0;
  }

  /** The Style Dictionary counterpart of {@link _applyConverter}: aliases written into the theme's own file. */
  private async _applyConverterJson(
    source: CollectionEntry, target: CollectionEntry, how: 'applied' | 'updated',
    say: (severity: 'success' | 'info' | 'warning' | 'error', message: string) => void,
    literalOf?: (rawValue: string) => string,
  ): Promise<boolean> {
    const graph = this._applyGraphOverrides(await this._graph());
    const asJson = (t: TokenEntry) => t as TokenEntry & { jsonFile?: string; jsonPath?: string[] };
    const pathByName = new Map<string, string[]>();
    for (const t of [...graph.tokens, ...graph.collections.flatMap(c => c.tokens)].map(asJson)) {
      if (t.jsonPath && !pathByName.has(t.name)) { pathByName.set(t.name, t.jsonPath); }
    }
    const members = target.tokens.map(asJson).flatMap(t =>
      t.jsonFile && t.jsonPath ? [{ name: t.name, file: t.jsonFile, path: t.jsonPath, dtcgType: t.dtcgType }] : []);
    if (members.length === 0) {
      say('warning', `Set Reversal can't find where ${target.label} is declared in the token files.`);
      return false;
    }

    const texts = new Map<string, string>();
    for (const file of new Set(members.map(m => m.file))) {
      const abs = this._resolveFile(file);
      const text = abs ? await this._getCurrentText(abs) : null;
      if (text !== null) { texts.set(file, text); }
    }
    const plan = planReversalJson(setViewOf(source), { prefix: target.prefix, tokens: members },
      name => pathByName.get(name), file => texts.get(file), literalOf);

    for (const [file, text] of plan.files) {
      const abs = this._resolveFile(file);
      if (abs) { this._stage.put(abs, text); }
    }
    if (plan.files.size > 0) { await this._commitStage(); }

    const report = describeReversal(plan, target.label, how, 'json');
    say(report.severity, report.message);
    return plan.notFound.length === 0 && !plan.refused;
  }

  /**
   * Run `task` after everything already queued. Messages from the canvas, a rebuild after a file
   * change and reconciling all read the graph and may write files, so they take turns: a graph
   * is never built from a file another task is half-way through writing, and graphs reach the
   * canvas in the order they were built.
   */
  private _enqueue(task: () => Promise<void>): void {
    this._msgQueue = this._msgQueue.then(task).catch(err => console.error('varcanvas: queued work failed', err));
  }

  /** Rebuild the graph after a file change, once: a save of several files is one rebuild. */
  private _queueRefresh(): void {
    if (this._refreshTimer) { clearTimeout(this._refreshTimer); }
    this._refreshTimer = setTimeout(() => {
      this._refreshTimer = undefined;
      this._enqueue(() => this._pushGraph());
    }, REFRESH_DELAY_MS);
  }

  /**
   * Pause a converter that kept rewriting its set on its own, and say so. Pausing is what a
   * hand-edited output does too, so the user resumes it the same way once the cause is gone.
   */
  private async _pauseRunaway(id: string, label: string): Promise<void> {
    this._converters = this._converters.map(c => (c.id === id ? { ...c, paused: true } : c));
    this._autoWrites.forget(id);
    this._saveSidecar();
    this._panel.webview.postMessage({ type: 'toast', severity: 'warning', message: autoPaused(label), duration: 12000 });
    await this._pushGraph();
  }

  /**
   * Whether a set may be regenerated because its seed moved, with nobody asking. Not when the
   * seed takes its colour from that set (the canvas does not ask then, so this is the second
   * check), and not when it has just been regenerated again and again.
   */
  private async _allowLiveGeneration(target: SetRef, prefix: string): Promise<boolean> {
    const conv = this._converters.find(c => isGenerator(c) && sameRef(c.target, target));
    if (!conv) { return true; }
    // Paused, by hand or by the guard: nothing is written for it until it is resumed.
    if (conv.paused) { return false; }
    const graph = this._applyGraphOverrides(await this._graph());
    if (loopedConverters(this._converters, graph.collections, graph.tokens).has(conv.id)) {
      this._panel.webview.postMessage({ type: 'toast', severity: 'warning', message: generatorRefusal.seedReadsSet, duration: 6000 });
      return false;
    }
    if (this._autoWrites.allow(conv.id)) { return true; }
    await this._pauseRunaway(conv.id, findCard(graph.collections, target)?.label ?? prefix.replace(/^--/, ''));
    return false;
  }

  /** Bring every live converter whose input moved back in step. */
  private async _reconcileConverters(retries = 3): Promise<void> {
    this._reconcileQueued = false;
    if (this._reconciling) { return; }
    // Another edit is part-way through staging: committing now would commit its half.
    if (!this._stage.isEmpty) {
      if (retries > 0) { setTimeout(() => this._enqueue(() => this._reconcileConverters(retries - 1)), 300); }
      return;
    }
    this._reconciling = true;
    try {
      const graph = this._applyGraphOverrides(await this._graph());
      const cards = graph.collections;
      const ctx = buildCompareCtx([...graph.tokens, ...cards.flatMap(c => c.tokens)], oklabDistance);
      const looped = loopedConverters(this._converters, cards, graph.tokens);
      for (const conv of [...this._converters]) {
        if (!conv.live || conv.paused || conv.sync === undefined || looped.has(conv.id)) { continue; }
        const ev = evaluateConverter(conv, cards, ctx);
        if (ev.status !== 'drifted' || ev.cause !== 'input' || !ev.source || !ev.target) { continue; }
        const state = `${setHash(setViewOf(ev.source))}:${setHash(setViewOf(ev.target))}`;
        if (this._reconcileAttempts.get(conv.id) === state) { continue; }
        this._reconcileAttempts.set(conv.id, state);
        if (!this._autoWrites.allow(conv.id)) { await this._pauseRunaway(conv.id, ev.target.label); continue; }
        await this._applyConverter(conv.id, 'updated');
      }
    } finally {
      this._reconciling = false;
    }
  }

  private _applyGraphOverrides(graph: TokenGraph): TokenGraph {
    // ── Step 0: overlay "Remap as…" type overrides everywhere a token appears
    // (flat list AND every collection's members) so cross-type connection
    // checks in the webview see the override no matter where the token lives.
    const applyType = (t: TokenEntry): TokenEntry => {
      const category = this._typeOverrides.get(t.name);
      return category ? { ...t, type: remapDisplayType(category), dtcgType: remapSpec(category).dtcgType } : t;
    };
    const graph0: TokenGraph = this._typeOverrides.size > 0
      ? {
          ...graph,
          tokens:      graph.tokens.map(applyType),
          collections: graph.collections.map(c => ({ ...c, tokens: c.tokens.map(applyType) })),
        }
      : graph;

    // ── Step 1: merge tier overrides (DTCG base + panel wins) ─────────────
    // The merged record also goes to the webview (as `tierOverrides`): it is how
    // the canvas tells a token the user pinned to a column from one that merely
    // sits at a depth. Without the panel's half, a token dropped into a column
    // that does not hold its depth's role is re-placed straight out of it.
    const overrides    = mergeTierOverrides(graph0.tierOverrides, this._tierOverrides);
    const hasOverrides = Object.keys(overrides).length > 0;

    // Panel override wins; fall back to DTCG override; else keep structural level.
    const tokens = hasOverrides
      ? graph0.tokens.map(t => (overrides[t.name] !== undefined ? { ...t, level: overrides[t.name] } : t))
      : graph0.tokens;

    // ── Step 2: resolve effective tflowCollections ─────────────────────────
    // TOK-10: panel collections (from sidecar / createCollection) take priority;
    // fall back to DTCG-sourced collections so they survive panel reload.
    const effectiveTflowCollections = this._tflowCollections.length > 0
      ? this._tflowCollections
      : graph0.tflowCollections;

    if (effectiveTflowCollections.length === 0) {
      // Still honour dissolved auto-detected collections even when no manual/
      // DTCG collections exist at all.
      const kept = this._dissolvedCollections.size > 0
        ? graph0.collections.filter(c => !this._dissolvedCollections.has(c.id))
        : graph0.collections;
      const collections = hasOverrides ? kept.map(c => applyOverridesToSet(c, overrides)) : kept;
      return { ...graph0, tokens, collections, tierOverrides: overrides };
    }

    // ── Step 3: convert TflowCollections → CollectionEntry[] ──────────────
    const tokenMap     = new Map(tokens.map(t => [t.name, t]));
    const manualMembers = new Set(effectiveTflowCollections.flatMap(tc => tc.members));
    const manualCollections: CollectionEntry[] = [];

    for (const tc of effectiveTflowCollections) {
      if (this._dissolvedCollections.has(tc.id)) { continue; }
      const members = tc.members
        .map(m => tokenMap.get(m))
        .filter((t): t is TokenEntry => t !== undefined);
      if (members.length === 0) { continue; }
      const level = Math.min(...members.map(t => t.level));
      const rawType = members[0].type;
      const type: CollectionEntry['type'] =
        rawType === 'color' || rawType === 'text' || rawType === 'spacing'
          ? rawType
          : 'unknown';
      manualCollections.push({
        id:     tc.id,
        prefix: tc.id,
        label:  tc.id.replace(/^--/, '').replace(/-/g, ' '),
        tokens: members,
        type,
        level,
        file:   members[0].file,
      });
    }

    // ── Step 4: suppress auto-detected collections whose members are in a manual
    // one, or that were explicitly dissolved via "Ungroup".
    const autoCollections = graph0.collections.filter(
      c => !c.tokens.some(t => manualMembers.has(t.name)) && !this._dissolvedCollections.has(c.id)
    );

    return {
      ...graph0,
      tokens,
      tierOverrides:    overrides,
      collections:      [...(hasOverrides ? autoCollections.map(c => applyOverridesToSet(c, overrides)) : autoCollections), ...manualCollections],
      tflowCollections: effectiveTflowCollections,
    };
  }

  /**
   * "Promote with backward chain" (TOK-7):
   * 1. Insert `--newPrimitiveName: <literal value>;` immediately before the original declaration.
   * 2. Rewrite the original declaration to `var(--newPrimitiveName)`.
   * Stages the change and commits as a single WorkspaceEdit.
   */
  private async _promoteWithChain(tokenName: string, newPrimitiveName: string): Promise<void> {
    const graph = await this._graph();
    const token = graph.tokens.find(t => t.name === tokenName);
    if (!token) {
      vscode.window.showErrorMessage(`var(anvas: token "${tokenName}" not found.`);
      return;
    }
    if (token.refs.length > 0) {
      vscode.window.showErrorMessage(
        `var(anvas: "${tokenName}" already holds a reference — only literal-value tokens can be chained.`
      );
      return;
    }

    if (this._isJsonMode()) {
      return this._promoteWithChainJson(tokenName, newPrimitiveName);
    }

    const declPath = this._resolveFile(token.file);
    if (!declPath) {
      vscode.window.showErrorMessage(`var(anvas: could not resolve file "${token.file}".`);
      return;
    }
    const text = await this._getCurrentText(declPath);
    if (text === null) {
      vscode.window.showErrorMessage(`var(anvas: could not read "${token.file}".`);
      return;
    }

    // Walk line-by-line, insert new primitive before the first matching declaration
    const lines  = text.split('\n');
    const result: string[] = [];
    let inserted = false;
    const escapedName = tokenName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declRe = new RegExp(`^([ \\t]*)${escapedName}\\s*:`);

    for (const line of lines) {
      if (!inserted && declRe.test(line)) {
        const indentMatch = line.match(/^([ \t]*)/);
        const indent      = indentMatch ? indentMatch[1] : '';
        // New primitive line
        result.push(`${indent}${newPrimitiveName}: ${token.rawValue};`);
        // Original line rewritten to var() reference
        result.push(line.replace(
          new RegExp(`(${escapedName}\\s*:\\s*)[^;]*(;)`),
          `$1var(${newPrimitiveName})$2`,
        ));
        inserted = true;
      } else {
        result.push(line);
      }
    }

    if (!inserted) {
      vscode.window.showErrorMessage(
        `var(anvas: could not locate declaration for "${tokenName}" in "${token.file}".`
      );
      return;
    }

    this._stage.put(declPath, result.join('\n'));
    await this._commitStage();
    this._panel.webview.postMessage({
      type:     'toast',
      severity: 'success',
      message:  `Chain created: ${newPrimitiveName} holds the literal; ${tokenName} now references it.`,
      duration: 6000,
    });
  }

  // ── SPIKE01: write-back operations ─────────────────────────────────────────
  //
  // All operations write through EditStage → _commitStage so every mutation is
  // a single WorkspaceEdit (one Undo step) and the webview gets a fresh graph.

  /**
   * Pick the CSS file that write-back targets:
   * 1. the StartupModal source-of-truth choice, when set and still present;
   * 2. else the file declaring the most custom properties (the de-facto
   *    token sheet of the workspace).
   */
  private async _targetCssFile(graph?: TokenGraph): Promise<string | undefined> {
    const g = graph ?? await this._graph();
    if (this._sourceOfTruth && g.files.includes(this._sourceOfTruth)) {
      return this._sourceOfTruth;
    }
    const counts = new Map<string, number>();
    for (const t of g.tokens) {
      counts.set(t.file, (counts.get(t.file) ?? 0) + 1);
    }
    let best: string | undefined;
    let bestCount = 0;
    for (const [file, n] of counts) {
      if (n > bestCount) { best = file; bestCount = n; }
    }
    return best;
  }

  /**
   * SPIKE01 — create a token set (shade ramp, M3 scheme, button set, …) in
   * the target CSS file. Members are appended after the last existing
   * declaration of the :root block, preceded by a section comment (none in stealth mode).
   * `label` is either an array prefix ('--shade-teal') or a human name
   * ('Material 3 scheme') — used for the comment and the toast.
   */
  private async _createArray(label: string, decls: NewDecl[]): Promise<void> {
    if (this._isJsonMode()) { return this._createArrayJson(label, decls); }
    const graph = await this._graph();

    // Refuse to double-create: if any member already exists, bail with a toast.
    const existing = new Set(graph.tokens.map(t => t.name));
    const clashes = decls.filter(d => existing.has(d.name)).map(d => d.name);
    if (clashes.length > 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `Set not created — ${clashes.length} token(s) already exist (${clashes[0]}…). Rename and retry.`,
        duration: 7000,
      });
      return;
    }

    const relFile = await this._targetCssFile(graph);
    if (!relFile) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: 'No CSS token file found to write into. Create a design system first.',
        duration: 7000,
      });
      return;
    }
    const absPath = this._resolveFile(relFile);
    if (!absPath) { return; }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return; }

    const cleanLabel = label.replace(/^--/, '');
    this._stage.put(absPath, insertSet(text, cleanLabel, decls, { comments: !this._stealth.on }));
    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Created ${decls.length} tokens (${cleanLabel}) in ${relFile}.`,
      duration: 6000,
    });
  }

  /**
   * Re-run a generator (colour shades or spacing steps) over an array that
   * already exists.
   *
   * The ramp/scale arrives keyed by step number; mapping it onto the variables
   * on disk happens here, because this is the side that knows what is actually
   * declared. `planShadeRegeneration` holds the invariant: every existing
   * variable is updated, none is renamed or deleted, so no `var()` reference or
   * `{alias}` into the set can break whichever step count was chosen. Shared by
   * `_regenerateShades` and `_regenerateSpacingSet` — `noun` only affects toast
   * wording ("shade" vs "step").
   */
  private async _regenerateArray(
    prefix: string,
    ramp: Array<{ step: number; value: string }>,
    noun: string,
  ): Promise<boolean> {
    if (ramp.length === 0) { return false; }
    const graph = await this._graph();

    const members  = graph.tokens.filter(t => t.name.startsWith(`${prefix}-`));
    const existing = readExistingShades(members.map(t => t.name), prefix);
    if (existing.length === 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `No numeric ${noun}s found under ${prefix} — nothing to regenerate.`,
        duration: 6000,
      });
      return false;
    }

    const plan = planShadeRegeneration(prefix, existing, ramp);
    const changed = this._isJsonMode()
      ? await this._stageRegenerationJson(graph, plan)
      : await this._stageRegenerationCss(graph, plan);

    // Nothing to write is still a run: the set already is what the ramp says.
    if (!changed) { return true; }
    await this._commitStage();

    const skipped = members.length - existing.length;
    this._panel.webview.postMessage({
      type: 'toast',
      severity: plan.reassignedToNearest ? 'warning' : 'success',
      message:
        (plan.reassignedToNearest
          ? `Regenerated ${prefix}: ${plan.updates.size} variables reassigned to their nearest ${noun}.`
          : `Regenerated ${prefix}: ${plan.updates.size} variables updated` +
            (plan.creates.length > 0 ? `, ${plan.creates.length} added.` : '.')) +
        (skipped > 0 ? ` ${skipped} non-numeric member(s) left untouched.` : ''),
      duration: 6000,
    });
    return true;
  }

  private async _regenerateShades(
    prefix: string,
    ramp: Array<{ step: number; hex: string }>,
  ): Promise<boolean> {
    return this._regenerateArray(prefix, ramp.map(r => ({ step: r.step, value: r.hex })), 'shade');
  }

  private async _regenerateSpacingSet(
    prefix: string,
    ramp: Array<{ step: number; value: string }>,
  ): Promise<void> {
    await this._regenerateArray(prefix, ramp, 'step');
  }

  /** CSS write-back for a regeneration: batch value update, then the surplus. */
  private async _stageRegenerationCss(graph: TokenGraph, plan: RegenPlan): Promise<boolean> {
    // Members can be spread over several stylesheets; each file gets the subset
    // of updates it actually declares.
    const fileOf = new Map(graph.tokens.map(t => [t.name, t.file]));
    const perFile = new Map<string, Map<string, string>>();
    for (const [name, value] of plan.updates) {
      const file = fileOf.get(name);
      if (!file) { continue; }
      const bucket = perFile.get(file) ?? new Map<string, string>();
      bucket.set(name, value);
      perFile.set(file, bucket);
    }

    let changed = false;
    for (const [relFile, values] of perFile) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { continue; }
      const updated = setDeclValues(text, values);
      if (updated !== text) { this._stage.put(absPath, updated); changed = true; }
    }

    if (plan.creates.length > 0) {
      // New steps go beside the array's existing members, after its last one.
      const anchor = [...plan.updates.keys()].pop();
      const relFile = (anchor && fileOf.get(anchor)) ?? await this._targetCssFile(graph);
      const absPath = relFile ? this._resolveFile(relFile) : undefined;
      if (absPath) {
        const text = await this._getCurrentText(absPath);
        if (text !== null) {
          const updated = insertDecls(text, plan.creates, { anchorName: anchor, selector: ':root' });
          if (updated !== text) { this._stage.put(absPath, updated); changed = true; }
        }
      }
    }

    return changed;
  }

  /** JSON write-back for a regeneration: surgical `$value` edits, then the surplus. */
  private async _stageRegenerationJson(graph: TokenGraph, plan: RegenPlan): Promise<boolean> {
    const byFile = this._jsonTokensByFile(graph, [...plan.updates.keys()]);
    let changed = false;

    for (const [relFile, tokens] of byFile) {
      changed = await this._stageJsonEdit(relFile, text => {
        let out = text;
        for (const token of tokens) {
          const value = plan.updates.get(token.name);
          if (value !== undefined) { out = setTokenValue(out, token.jsonPath, value); }
        }
        return out;
      }) || changed;
    }

    if (plan.creates.length > 0) {
      // Land the new steps in the group the existing members live in.
      const anchorName = [...plan.updates.keys()][0];
      const anchor = anchorName ? this._jsonTokenIn(graph, anchorName) : undefined;
      const relFile = anchor?.jsonFile ?? await this._targetJsonFile(graph);
      const groupPath = anchor ? anchor.jsonPath.slice(0, -1) : [];
      if (relFile) {
        const inserts: NewJsonToken[] = plan.creates.map(decl => ({
          key:   leafKeyFor(decl.name, decl.name, [...groupPath, '']),
          value: decl.value,
          type:  'color',
        }));
        changed = await this._stageJsonEdit(relFile, text =>
          insertTokens(text, groupPath, inserts),
        ) || changed;
      }
    }

    return changed;
  }

  /**
   * SPIKE01 — delete every member of an array in one staged write per file.
   * One WorkspaceEdit → one VS Code Undo step; the webview's own Undo
   * restores via 'restoreTokens'.
   */
  private async _deleteArray(tokenNames: string[]): Promise<void> {
    if (this._isJsonMode()) { return this._deleteTokensJson(tokenNames); }
    const graph = await this._graph();
    const nameSet = new Set(tokenNames);
    const files = new Set(graph.tokens.filter(t => nameSet.has(t.name)).map(t => t.file));
    if (files.size === 0) { return; }

    for (const relFile of files) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { continue; }
      const updated = removeDecls(text, tokenNames);
      if (updated !== text) { this._stage.put(absPath, updated); }
    }
    await this._commitStage();

    const orphans = graph.tokens.filter(
      t => !nameSet.has(t.name) && t.refs.some(r => nameSet.has(r)),
    ).length;
    this._panel.webview.postMessage({
      type: 'toast',
      severity: orphans > 0 ? 'warning' : 'info',
      message: orphans > 0
        ? `Deleted ${tokenNames.length} tokens. ${orphans} token${orphans === 1 ? '' : 's'} still reference them.`
        : `Deleted ${tokenNames.length} tokens.`,
      duration: 5000,
    });
  }

  /**
   * "Duplicate token": a copy on the line right after the original, in the
   * original's file (CSS), or as the next key in its group (JSON). The copy
   * takes the original's base value; themed overrides are not copied. The
   * webview picks the name, so its Undo knows what to remove.
   */
  private async _duplicateToken(tokenName: string, newName: string): Promise<void> {
    const graph = await this._graph();
    if (graph.tokens.some(t => t.name === newName)) { return; }

    if (this._isJsonMode()) {
      const token = this._jsonTokenIn(graph, tokenName);
      if (!token) { return; }
      const newKey  = leafKeyFor(tokenName, newName, token.jsonPath);
      const changed = await this._stageJsonEdit(token.jsonFile, text => duplicateTokenAfter(text, token.jsonPath, newKey));
      if (!changed) { return; }
      await this._commitStage();
    } else {
      const token = graph.tokens.find(t => t.name === tokenName);
      if (!token) { return; }
      const absPath = this._resolveFile(token.file);
      if (!absPath) { return; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { return; }
      const updated = insertDecls(text, [{ name: newName, value: token.rawValue }], { anchorName: tokenName });
      if (updated === text) { return; }
      this._stage.put(absPath, updated);
      await this._commitStage();
    }
    // Open the copy's name for renaming, as a newly created token does.
    this._panel.webview.postMessage({ type: 'focusToken', tokenName: newName });
  }

  /** Re-insert a deleted array after its original neighbour (webview Undo). */
  private async _restoreTokens(decls: NewDecl[], file: string, anchorName?: string): Promise<void> {
    if (decls.length === 0) { return; }
    if (this._isJsonMode()) { return this._insertTokensJson(decls, file); }
    const absPath = this._resolveFile(file);
    if (!absPath) { return; }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return; }

    const updated = insertDecls(text, decls, { anchorName, selector: ':root' });
    if (updated === text) { return; }
    this._stage.put(absPath, updated);
    await this._commitStage();
  }

  /**
   * Add one or more individual tokens to an existing collection: physically
   * relocates their declarations to sit immediately after the collection's
   * last member AS DECLARED IN THE FILE (by file position, not by numeric
   * step — "the bottom of the line where the group is located"). Same-file
   * or cross-file moves both stage into one WorkspaceEdit/Undo step.
   */
  private async _addTokensToCollection(tokenNames: string[], collectionId: string): Promise<void> {
    if (this._isJsonMode()) { return this._addTokensToCollectionJson(tokenNames, collectionId); }
    const graph = this._applyOverrides(await this._graph());
    const coll  = findSetCard(graph, collectionId);
    if (!coll || coll.tokens.length === 0) { return; }

    const memberNames = new Set(coll.tokens.map(t => t.name));
    const toMove = graph.tokens.filter(t => tokenNames.includes(t.name) && !memberNames.has(t.name));
    if (toMove.length === 0) { return; }

    const targetAbsPath = this._resolveFile(coll.file);
    if (!targetAbsPath) { return; }
    const targetTextBefore = await this._getCurrentText(targetAbsPath);
    if (targetTextBefore === null) { return; }

    // Anchor = the member that's physically LAST in the file — not the
    // highest numeric step, which may not be the same declaration.
    const memberDecls = scanDecls(targetTextBefore).filter(d => memberNames.has(d.name));
    if (memberDecls.length === 0) { return; }
    const lastMember = memberDecls.reduce((a, b) => (b.startLine > a.startLine ? b : a));

    // Strip each moved token's existing declaration out of its own file
    // (same file as the collection, or a different one) — staged so the
    // whole move commits as a single WorkspaceEdit.
    const byFile = new Map<string, TokenEntry[]>();
    for (const t of toMove) {
      if (!byFile.has(t.file)) { byFile.set(t.file, []); }
      byFile.get(t.file)!.push(t);
    }
    for (const [relFile, toks] of byFile) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { continue; }
      const updated = removeDecls(text, toks.map(t => t.name));
      if (updated !== text) { this._stage.put(absPath, updated); }
    }

    // Insert after the collection's last member, preserving the caller's
    // order and each token's original raw value — only its location moves.
    const newDecls: NewDecl[] = tokenNames
      .map(n => toMove.find(t => t.name === n))
      .filter((t): t is TokenEntry => t !== undefined)
      .map(t => ({ name: t.name, value: t.rawValue }));

    const targetTextAfterRemovals = this._stage.getText(targetAbsPath) ?? targetTextBefore;
    const finalTarget = insertDecls(targetTextAfterRemovals, newDecls, {
      anchorName: lastMember.name,
      selector:   lastMember.selector,
    });
    this._stage.put(targetAbsPath, finalTarget);

    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Added ${newDecls.length} token${newDecls.length === 1 ? '' : 's'} to ${coll.label}.`,
      duration: 5000,
    });
  }

  /** SPIKE01 — create one placeholder token, uniquely named, in the target file. */
  private async _createSingleToken(
    level: number | undefined, sourceRef?: string, kind?: 'shadow' | 'font' | 'string',
    targetPath?: string,
    /**
     * The column to draw the new token in, when that is not where its depth would
     * put it (VAR-167). Set as its tier override before the graph is pushed, so
     * it appears where "+" was pressed.
     */
    pinLevel?: number,
    /**
     * A name and value the user has already entered on the canvas. Without them
     * this makes a placeholder (a shadow or font, which have no single value to
     * ask for); with them the token is written exactly as typed.
     */
    chosenName?: string,
    chosenValue?: string,
    /** The file the user chose for it; one of the files the graph reads. Without one, the column's own. */
    chosenFile?: string,
  ): Promise<void> {
    const graph = await this._graph();
    if (chosenFile !== undefined && !graph.files.includes(chosenFile)) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `${chosenFile} is not one of the files in the File Manager. Nothing was created.`,
        duration: 6000,
      });
      return;
    }
    const existing = new Set(graph.tokens.map(t => t.name));
    // A typed start (VAR-160, VAR-159, VAR-174): the value already parses as
    // its type, so the token lands as the right card with every field ready.
    const STARTS = {
      shadow: { base: '--shadow-new', value: '0px 2px 4px 0px rgba(0, 0, 0, 0.2)' },
      font:   { base: '--font-new',   value: '400 16px/1.5 sans-serif' },
      string: { base: '--text-new',   value: '"Text"' },
    };
    const start = kind ? STARTS[kind] : undefined;
    const named = chosenName?.trim();
    const base = named ? (named.startsWith('--') ? named : `--${named}`) : start?.base ?? '--new-token';
    let name = base;
    for (let i = 2; existing.has(name); i++) { name = `${base}-${i}`; }

    const value = chosenValue?.trim() || start?.value || resolveNewTokenValue(graph, level, sourceRef);
    // The name is already entered, so the webview pans to the new card but does not open it for renaming.
    const focus = () => this._panel.webview.postMessage({ type: 'focusToken', tokenName: name, ...(named ? { edit: false } : {}) });

    if (pinLevel !== undefined) { this._tierOverrides.set(name, pinLevel); }

    if (this._isJsonMode()) {
      await this._createArrayJson(name, [{ name, value }], chosenFile);
      focus();
      return;
    }

    // VAR-126: the column's own target file/folder (VAR-81/VAR-124) or,
    // failing that, the same file as the column's own last token — not the
    // workspace-wide "most declarations" file _targetCssFile falls back to,
    // which has no idea which column asked.
    const relFile = chosenFile ?? (level !== undefined
      ? pickColumnTargetFile(graph.tokens, level, targetPath, graph.fileOrder ?? graph.files)
      : undefined) ?? await this._targetCssFile(graph);
    if (!relFile) { return; }
    const absPath = this._resolveFile(relFile);
    if (!absPath) { return; }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return; }

    this._stage.put(absPath, insertDecls(text, [{ name, value }], { selector: ':root' }));
    // _commitStage() posts the updated 'tokenGraph' (including this new
    // decl) before returning, so 'focusToken' below is guaranteed to arrive
    // after the graph the webview needs to locate and pan to it.
    await this._commitStage();
    focus();
  }


  /**
   * A token put between two others: `name` is written to `file` with the value `var(source)`,
   * and `target`, which referenced `source`, now references `name` instead. One commit, so one
   * undo takes both back.
   */
  private async _createBridgeToken(
    name: string, source: string, target: string, file: string, pinLevel?: number,
  ): Promise<void> {
    const refuse = (message: string) => this._panel.webview.postMessage({ type: 'toast', severity: 'error', message, duration: 6000 });
    const graph = await this._graph();
    if (graph.tokens.some(t => t.name === name)) { refuse(`${name.replace(/^--/, '')} already exists. Nothing was created.`); return; }
    if (!graph.files.includes(file)) { refuse(`${file} is not one of the files in the File Manager. Nothing was created.`); return; }
    const to = graph.tokens.find(t => t.name === target);
    if (!to || !graph.tokens.some(t => t.name === source)) { refuse('The connection is gone. Nothing was created.'); return; }
    const value = `var(${source})`;

    if (this._isJsonMode()) {
      const groupKey = name.replace(/^--/, '');
      const key      = leafKeyFor(name, name, [groupKey, '']);
      const token    = this._jsonTokenIn(graph, target);
      if (!token) { refuse('The connection is gone. Nothing was created.'); return; }
      const made = await this._stageJsonEdit(file, text => insertTokens(text, [groupKey], [{
        key, value: cssValueToDtcg(value, graph, name), type: dtcgTypeFor(name, value),
      }]));
      if (!made) { refuse('Nothing was created.'); return; }
      await this._stageJsonEdit(token.jsonFile, text => setTokenAlias(text, token.jsonPath, [groupKey, key]));
    } else {
      const absPath = this._resolveFile(file);
      const toPath  = this._resolveFile(to.file);
      if (!absPath || !toPath) { refuse('Could not find the file. Nothing was created.'); return; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { refuse('Could not read the file. Nothing was created.'); return; }
      // Both edits are worked out before either is staged, so a refusal leaves any pending edits as they were.
      const withToken = insertDecls(text, [{ name, value }], { selector: ':root' });
      const targetText = absPath === toPath ? withToken : await this._getCurrentText(toPath);
      if (targetText === null) { refuse('Could not read the file. Nothing was created.'); return; }
      const repoint = new Map([[target, `var(${name})`]]);
      let next = setDeclValues(targetText, repoint, to.selector);
      if (next === targetText && (to.otherDecls?.length ?? 0) === 0) { next = setDeclValues(targetText, repoint); }
      if (next === targetText) { refuse(`Could not point ${target.replace(/^--/, '')} at the new token. Nothing was created.`); return; }
      if (absPath === toPath) { this._stage.put(absPath, next); }
      else { this._stage.put(absPath, withToken); this._stage.put(toPath, next); }
    }
    if (pinLevel !== undefined) { this._tierOverrides.set(name, pinLevel); }
    await this._commitStage();
    this._panel.webview.postMessage({ type: 'focusToken', tokenName: name, edit: false });
  }

  /**
   * SPIKE01 — rename a token array: every member declaration plus every
   * var() reference across all workspace CSS files, and the matching DTCG
   * group (with alias refs) in *.tokens.json files. One WorkspaceEdit.
   */
  /**
   * Rename a set, taking its converters with it. They are renamed *first*: the
   * rename pushes a fresh graph, and a converter still pointing at the old name
   * would show as a missing end — and its reversal be detected anew.
   */
  private async _renameArrayKeepingConverters(prefix: string, newPrefix: string): Promise<void> {
    const before = { converters: this._converters, dismissed: this._dismissedConverters };
    const renamed = renameSetRefs(before, prefix, newPrefix);
    if (renamed.changed) {
      this._converters = renamed.state.converters;
      this._dismissedConverters = renamed.state.dismissed;
      this._saveSidecar();
    }
    await this._renameArray(prefix, newPrefix);
    if (!renamed.changed) { return; }
    // The rename can be refused (a name already in use). Then nothing moved, so
    // neither should the converters.
    const graph = await this._graph();
    if (graph.tokens.some(t => t.name.startsWith(`${prefix}-`))) {
      this._converters = before.converters;
      this._dismissedConverters = before.dismissed;
      this._saveSidecar();
    }
  }

  private async _renameArray(prefix: string, newPrefix: string): Promise<void> {
    if (this._isJsonMode()) { return this._renameArrayJson(prefix, newPrefix); }
    const wsRoot = this._getWorkspaceRoot();
    if (!wsRoot) { return; }
    const graph = await this._graph();

    const memberNames = graph.tokens.map(t => t.name);
    const plan = planArrayRename(memberNames, prefix, newPrefix);
    if (plan.size === 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `No members of ${prefix} found — nothing renamed.`,
        duration: 5000,
      });
      return;
    }

    // Collision check: any target name already taken?
    const existing = new Set(memberNames);
    const collisions = [...plan.values()].filter(n => existing.has(n));
    if (collisions.length > 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `Rename blocked — ${collisions[0]} already exists.`,
        duration: 7000,
      });
      return;
    }

    // CSS: apply the plan to every file that declares or references a member.
    for (const relFile of graph.files) {
      const absPath = this._resolveFile(relFile);
      if (!absPath) { continue; }
      const text = await this._getCurrentText(absPath);
      if (text === null) { continue; }
      const updated = renameTokensInText(text, plan);
      if (updated !== text) { this._stage.put(absPath, updated); }
    }

    // DTCG JSON mirror: keep any sibling token files in step with the CSS rename.
    // Scans every JSON file rather than the old `**/*.tokens.json` pattern, which
    // matched nothing in a real Style Dictionary project, and edits through the
    // staging overlay instead of re-reading from disk behind unsaved buffers.
    const groupKey    = prefix.replace(/^--/, '');
    const newGroupKey = newPrefix.replace(/^--/, '');
    const dtcgUris = await vscode.workspace.findFiles('**/*.json', EXCLUDE_GLOB);
    for (const uri of dtcgUris) {
      const relFile = toWorkspaceRelative(uri.fsPath, wsRoot);
      await this._stageJsonEdit(relFile, text =>
        hasToken(text, [groupKey]) ? renameKey(text, [groupKey], newGroupKey) : text,
      );
    }

    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Renamed array ${prefix} → ${newPrefix} (${plan.size} tokens, refs updated).`,
      duration: 6000,
    });
  }

  /**
   * VAR-170: tokens dropped on an address — a file, and a neighbour in it. One gesture
   * for the order within a file and for a move between files; which of the two it is
   * follows from where each token is now (lib/moveTokens.ts).
   *
   * Every outcome is reported. A drop whose files changed since the canvas drew them
   * (`revs`, the fingerprints it was drawn from) is rejected and the canvas refreshed,
   * never applied to lines that have moved. Both files are staged into one commit, so
   * the move is one Undo step.
   */
  private async _moveTokens(message: Record<string, unknown>): Promise<void> {
    const say = (severity: 'success' | 'info' | 'warning' | 'error', text: string) =>
      this._panel.webview.postMessage({ type: 'toast', severity, message: text, duration: severity === 'warning' ? 8000 : 5000 });
    const names = Array.isArray(message.names) ? message.names.filter((n): n is string => typeof n === 'string') : [];
    const target = (typeof message.target === 'object' && message.target !== null ? message.target : {}) as { file?: unknown; after?: unknown; before?: unknown };
    const targetFile = typeof target.file === 'string' ? target.file : '';
    const after  = typeof target.after  === 'string' ? target.after  : undefined;
    const before = typeof target.before === 'string' ? target.before : undefined;
    const revs = (typeof message.revs === 'object' && message.revs !== null ? message.revs : {}) as Record<string, unknown>;
    if (names.length === 0 || targetFile === '') { return; }

    // Rejected, the canvas has put the cards where the drop said: tell it to go back to what the
    // files say, then send them.
    const reject = async (text: string, severity: 'warning' | 'info' = 'warning') => {
      this._panel.webview.postMessage({ type: 'moveRejected' });
      say(severity, text);
      await this._pushGraph();
    };
    const graph = await this._graph();
    const jsonMode = this._isJsonMode();
    const row = (name: string) => (jsonMode ? this._jsonTokenIn(graph, name) : graph.tokens.find(t => t.name === name));
    const rows = names.map(n => ({ name: n, row: row(n) }));
    if (rows.some(r => !r.row)) { return reject(moveMessage.refused.missing); }

    // The files this drop depends on must still be what the canvas saw.
    const fileOf = (t: TokenEntry) => (jsonMode ? (t as JsonTokenEntry).jsonFile : t.file);
    const involved = [...new Set([targetFile, ...rows.map(r => fileOf(r.row!))])];
    const current = fileRevsOf(graph.tokens);
    if (staleFiles(revs, current, involved).length > 0) { return reject(moveMessage.stale); }

    const texts = new Map<string, string>();
    for (const file of involved) {
      const abs = this._resolveFile(file);
      const text = abs ? await this._getCurrentText(abs) : null;
      if (text !== null) { texts.set(file, text); }
    }

    const outcome = jsonMode
      ? planJsonMove(
          texts,
          rows.map(r => ({ name: r.name, file: (r.row as JsonTokenEntry).jsonFile, path: (r.row as JsonTokenEntry).jsonPath })),
          {
            file: targetFile,
            ...(after  && row(after)  ? { after:  { name: after,  path: (row(after)  as JsonTokenEntry).jsonPath } } : {}),
            ...(before && row(before) ? { before: { name: before, path: (row(before) as JsonTokenEntry).jsonPath } } : {}),
          },
        )
      : planMove(
          texts,
          rows.map(r => ({ name: r.name, file: r.row!.file, scope: r.row!.selector ?? '' })),
          { file: targetFile, ...(after ? { after } : {}), ...(before ? { before } : {}) },
        );

    if (outcome.status === 'noop') { return; }
    if (outcome.status === 'refused') {
      return reject(outcome.reason === 'scope' && jsonMode ? moveMessage.refusedJson : moveMessage.refused[outcome.reason]);
    }

    for (const [file, text] of outcome.texts) {
      const abs = this._resolveFile(file);
      if (abs && text !== texts.get(file)) { this._stage.put(abs, text); }
    }
    await this._commitStage();

    if (!outcome.crossFile) { say('info', moveMessage.reordered(1)); return; }
    const themed = rows.some(r => (r.row!.otherDecls?.length ?? 0) > 0);
    say('success', `${moveMessage.moved(outcome.moved, targetFile)}${themed ? ` ${moveMessage.themedStay}` : ''}`);
    const late = loadedAfterDependents(
      rows.map(r => ({ name: r.name, file: fileOf(r.row!) })),
      targetFile,
      graph.tokens.map(t => ({ name: t.name, file: fileOf(t), refs: t.refs })),
      graph.fileOrder ?? graph.files,
    );
    if (late.length > 0) { say('warning', moveMessage.loadOrder(late, targetFile)); }
  }

  /**
   * SPIKE01 — create a design system from scratch: a fresh token stylesheet
   * seeded with starter tokens, registered as the Project's source of Truth.
   */
  private async _createDesignSystem(name: string, fileName?: string): Promise<void> {
    const wsRoot = this._getWorkspaceRoot();
    if (!wsRoot) { return; }

    const jsonMode = this._isJsonMode();
    const slug = (fileName ?? name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const relFile = fileName ?? `${slug}.tokens.${jsonMode ? 'json' : 'css'}`;
    const absPath = path.join(wsRoot, relFile);
    if (fs.existsSync(absPath)) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `${relFile} already exists — pick another name.`,
        duration: 7000,
      });
      return;
    }

    // Seed the format that this workspace treats as source of truth — writing a
    // stylesheet into a JSON-sourced project would just be overwritten by the
    // next Style Dictionary build.
    const contents = jsonMode
      ? scaffoldTokenFile(slug || 'token', [
          { key: 'seed-primary', value: '#1683ff', type: 'color' },
          { key: 'seed-neutral', value: '#7d7d7d', type: 'color' },
          { key: 'spacing-8',    value: '8px',     type: 'dimension' },
          { key: 'surface-app',  value: `{${slug || 'token'}.seed-neutral}`, type: 'color' },
        ])
      : scaffoldStylesheet(name, [
          { name: 'seed-primary',   value: '#1683ff' },
          { name: 'seed-neutral',   value: '#7d7d7d' },
          { name: 'spacing-8',      value: '8px' },
          { name: 'surface-app',    value: 'var(--seed-neutral)' },
        ], { comments: !this._stealth.on });
    fs.writeFileSync(absPath, contents, 'utf8');

    this._sourceOfTruth = relFile;
    this._saveSidecar();

    // File watcher will also fire, but push immediately for responsiveness.
    const graph = this._applyOverrides(await this._graph());
    this._postGraph(graph);
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Design system "${name}" created at ${relFile} — now the Project's source of Truth.`,
      duration: 7000,
    });
  }

  /**
   * Delete a token's declaration(s). Staged + committed as one WorkspaceEdit,
   * so VS Code's Undo restores it in a single step; the webview's own Undo
   * button restores it via the 'restoreToken' message.
   */
  private async _deleteToken(tokenName: string): Promise<void> {
    if (this._isJsonMode()) { return this._deleteTokensJson([tokenName]); }
    const graph = await this._graph();
    const token = graph.tokens.find(t => t.name === tokenName);
    if (!token) { return; }
    const absPath = this._resolveFile(token.file);
    if (!absPath) { return; }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return; }

    const updated = removeDecls(text, [tokenName]);
    if (updated === text) { return; }
    this._stage.put(absPath, updated);
    await this._commitStage();

    const orphans = graph.tokens.filter(t => t.refs.includes(tokenName)).length;
    this._panel.webview.postMessage({
      type: 'toast',
      severity: orphans > 0 ? 'warning' : 'info',
      message: orphans > 0
        ? `Deleted ${tokenName}. ${orphans} token${orphans === 1 ? '' : 's'} still reference it.`
        : `Deleted ${tokenName}.`,
      duration: 5000,
    });
  }

  // ── A set's members, from the panel ──────────────────────────────────────

  /**
   * Delete one member of a set. Every declaration of it goes, and each token that
   * read it gets its value written in instead, resolved to a literal in that
   * token's own scope (its dark value in a dark block). One undo step.
   */
  private async _deleteSetMember(tokenName: string, opId: string): Promise<void> {
    if (this._isJsonMode()) { return this._toast('warning', setMemberMessage.json); }
    const graph = this._applyOverrides(await this._graph());
    if (!graph.tokens.some(t => t.name === tokenName)) {
      await this._pushGraph();
      return this._toast('warning', setMemberMessage.notFound(tokenName));
    }
    const files = await this._readFiles(graph.files);

    // Every token's declared value by scope, for following references to a literal.
    const declared = new Map<string, Map<string, string>>();
    for (const { text } of files) {
      for (const d of scanDecls(text)) {
        const byScope = declared.get(d.name) ?? new Map<string, string>();
        if (!byScope.has(d.scope)) { byScope.set(d.scope, d.value); }
        declared.set(d.name, byScope);
      }
    }
    const base = new Map(graph.tokens.map(t => [t.name, t.rawValue]));
    const valueOf = (name: string, scope: string) => declared.get(name)?.get(scope) ?? base.get(name);

    let inlined = 0;
    for (const { absPath, text } of files) {
      inlined += scanDecls(text).filter(d => d.name !== tokenName && readsToken(d.value, tokenName)).length;
      const out = removeDecls(inlineDeletedRefs(text, tokenName, scope => literalValue(tokenName, scope, valueOf)), [tokenName]);
      if (out !== text) { this._stage.put(absPath, out); }
    }
    this._recordFileOp(opId, files, {});
    await this._commitStage();
    this._toast(inlined > 0 ? 'warning' : 'info', setMemberMessage.deleted(tokenName, inlined));
  }

  /**
   * Take one member out of its set. Its declaration is cut and pasted under the set,
   * after one blank line, in every block where the set is declared beside it; one in
   * another file moves to the set's file. It is remembered as unlinked, since the set
   * would otherwise claim it again by its name. One undo step.
   */
  private async _unlinkSetMember(tokenName: string, collectionId: string, opId: string): Promise<void> {
    if (this._isJsonMode()) { return this._toast('warning', setMemberMessage.json); }
    const graph = this._applyOverrides(await this._graph());
    const coll = findSetCard(graph, collectionId);
    const token = graph.tokens.find(t => t.name === tokenName);
    if (!coll || !token || !coll.tokens.some(t => t.name === tokenName)) {
      await this._pushGraph();
      return this._toast('warning', setMemberMessage.notFound(tokenName));
    }
    const others = coll.tokens.filter(t => t.name !== tokenName).map(t => t.name);
    const files = await this._readFiles(graph.files);

    let movedInSetFile = false;
    for (const { rel, absPath, text } of files) {
      let out = text;
      for (const scope of new Set(scanDecls(text).filter(d => d.name === tokenName).map(d => d.scope))) {
        const moved = unlinkInText(out, tokenName, others, scope);
        if (moved !== null) { out = moved; if (rel === coll.file) { movedInSetFile = true; } }
      }
      if (out !== text) { this._stage.put(absPath, out); }
    }
    // Declared in a file of its own: its base declaration goes to the set's file.
    if (!movedInSetFile && token.file !== coll.file) {
      const from = files.find(f => f.rel === token.file);
      const to   = files.find(f => f.rel === coll.file);
      const own  = from && scanDecls(from.text).find(d => d.name === tokenName);
      const setScope = to && scanDecls(to.text).find(d => others.includes(d.name))?.scope;
      if (from && to && own && setScope) {
        const { text: cut, taken } = takeDecls(this._stage.getText(from.absPath) ?? from.text, [{ name: tokenName, scope: own.scope }]);
        const pasted = taken[0] && pasteUnderSet(this._stage.getText(to.absPath) ?? to.text, taken[0], others, setScope);
        if (pasted) { this._stage.put(from.absPath, cut); this._stage.put(to.absPath, pasted); }
      }
    }

    this._unlinkedMembers.add(tokenName);
    this._saveSidecar();
    const moved = !this._stage.isEmpty;
    this._recordFileOp(opId, files, { unlinked: tokenName });
    if (moved) { await this._commitStage(); } else { await this._pushGraph(); }
    this._toast('success', moved ? setMemberMessage.unlinked(tokenName, coll.label) : setMemberMessage.unlinkedInPlace(tokenName, coll.label));
  }

  /** Undo or redo a recorded edit: each file gets its other text back, if no one has changed it since. */
  private async _revertFileOp(opId: string, direction: 'undo' | 'redo'): Promise<void> {
    const op = this._fileOps.get(opId);
    if (!op) { return; }
    for (const f of op.files) {
      const now = await this._getCurrentText(f.absPath);
      if (now !== (direction === 'undo' ? f.after : f.before)) {
        this._stage.discard();
        await this._pushGraph();
        return this._toast('warning', setMemberMessage.stale);
      }
      this._stage.put(f.absPath, direction === 'undo' ? f.before : f.after);
    }
    if (op.unlinked) {
      if (direction === 'undo') { this._unlinkedMembers.delete(op.unlinked); } else { this._unlinkedMembers.add(op.unlinked); }
      this._saveSidecar();
    }
    if (this._stage.isEmpty) { await this._pushGraph(); } else { await this._commitStage(); }
  }

  /** The files' current text, for an edit that may touch any of them. */
  private async _readFiles(rels: readonly string[]): Promise<Array<{ rel: string; absPath: string; text: string }>> {
    const out: Array<{ rel: string; absPath: string; text: string }> = [];
    for (const rel of rels) {
      const absPath = this._resolveFile(rel);
      const text = absPath ? await this._getCurrentText(absPath) : null;
      if (absPath && text !== null) { out.push({ rel, absPath, text }); }
    }
    return out;
  }

  /** Remember what the staged edit changes, so the canvas can undo it as one step. */
  private _recordFileOp(opId: string, read: ReadonlyArray<{ absPath: string; text: string }>, extra: Omit<FileOp, 'files'>): void {
    const before = new Map(read.map(f => [f.absPath, f.text]));
    const files = [...this._stage.entries()].flatMap(([absPath, after]) => {
      const was = before.get(absPath);
      return was === undefined ? [] : [{ absPath, before: was, after }];
    });
    this._fileOps.set(opId, { files, ...extra });
  }

  private _toast(severity: 'info' | 'success' | 'warning' | 'error', message: string): void {
    this._panel.webview.postMessage({ type: 'toast', severity, message, duration: 6000 });
  }

  /** Re-insert a deleted token after its original neighbour (webview Undo). */
  private async _restoreToken(
    tokenName: string,
    value: string,
    file: string,
    anchorName?: string,
  ): Promise<void> {
    if (this._isJsonMode()) { return this._insertTokensJson([{ name: tokenName, value }], file); }
    const absPath = this._resolveFile(file);
    if (!absPath) { return; }
    const text = await this._getCurrentText(absPath);
    if (text === null) { return; }

    const updated = insertDecls(text, [{ name: tokenName, value }], {
      anchorName,
      selector: ':root',
    });
    if (updated === text) { return; }
    this._stage.put(absPath, updated);
    await this._commitStage();
  }

  // ── JSON write-back: counterparts of the CSS operations above ─────────────
  //
  // Each mirrors the CSS handler it is routed from, but edits the DTCG file the
  // token actually lives in. In JSON mode nothing here ever writes CSS: that is
  // a build artifact, and anything written to it is discarded by the next
  // `style-dictionary build`.

  /**
   * JSON counterpart of _promoteWithChain: extract a literal into a new
   * primitive token and repoint the original at it via a DTCG alias.
   */
  private async _promoteWithChainJson(tokenName: string, newPrimitiveName: string): Promise<void> {
    const token = await this._jsonToken(tokenName);
    if (!token) { return; }

    const groupPath = token.jsonPath.slice(0, -1);
    const newKey    = leafKeyFor(tokenName, newPrimitiveName, [...groupPath, '']);
    const newPath   = [...groupPath, newKey];

    const changed = await this._stageJsonEdit(token.jsonFile, text => {
      const withPrimitive = insertTokens(text, groupPath, [
        { key: newKey, value: coerceJsonValue(token.rawValue, token.dtcgType), type: token.dtcgType },
      ]);
      return setTokenAlias(withPrimitive, token.jsonPath, newPath);
    });
    if (changed) { await this._commitStage(); }
  }

  /** Group tokens by the JSON file that declares them, from one graph build. */
  private _jsonTokensByFile(graph: TokenGraph, names: string[]): Map<string, JsonTokenEntry[]> {
    const byFile = new Map<string, JsonTokenEntry[]>();
    for (const name of names) {
      const token = this._jsonTokenIn(graph, name);
      if (!token) { continue; }
      const list = byFile.get(token.jsonFile) ?? [];
      list.push(token);
      byFile.set(token.jsonFile, list);
    }
    return byFile;
  }

  /**
   * Pick the JSON file new tokens should be written into: the one already
   * declaring the most tokens for the active theme. Mirrors the CSS
   * target-file heuristic in _targetCssFile.
   */
  private async _targetJsonFile(graph: TokenGraph): Promise<string | undefined> {
    const counts = new Map<string, number>();
    for (const t of graph.tokens) {
      if (t.theme && t.theme !== graph.activeTheme) { continue; }
      if (!t.jsonFile) { continue; }
      counts.set(t.jsonFile, (counts.get(t.jsonFile) ?? 0) + 1);
    }
    let best: string | undefined;
    let bestCount = 0;
    for (const [file, n] of counts) {
      if (n > bestCount) { best = file; bestCount = n; }
    }
    return best;
  }

  /** JSON counterpart of _createArray — write a generated set into a DTCG group. */
  private async _createArrayJson(label: string, decls: NewDecl[], intoFile?: string): Promise<void> {
    const graph = await this._graph();

    const existing = new Set(graph.tokens.map(t => t.name));
    const clashes = decls.filter(d => existing.has(d.name)).map(d => d.name);
    if (clashes.length > 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `Set not created — ${clashes.length} token(s) already exist (${clashes[0]}…). Rename and retry.`,
        duration: 7000,
      });
      return;
    }

    const relFile = intoFile ?? await this._targetJsonFile(graph);
    if (!relFile) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: 'No token JSON file found to write into. Create a design system first.',
        duration: 7000,
      });
      return;
    }

    const groupKey = label.replace(/^--/, '');
    const tokens: NewJsonToken[] = decls.map(d => ({
      key:   leafKeyFor(d.name, d.name, [groupKey, '']),
      value: cssValueToDtcg(d.value, graph, d.name),
      type:  dtcgTypeFor(d.name, d.value),
    }));

    const changed = await this._stageJsonEdit(relFile, text =>
      insertTokens(text, [groupKey], tokens),
    );
    if (!changed) { return; }
    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Created ${decls.length} tokens (${groupKey}) in ${relFile}.`,
      duration: 6000,
    });
  }

  /** JSON counterpart of _restoreToken(s) — put deleted tokens back. */
  private async _insertTokensJson(decls: NewDecl[], file: string): Promise<void> {
    if (decls.length === 0) { return; }
    const graph = await this._graph();
    const relFile = file.endsWith('.json') ? file : await this._targetJsonFile(graph);
    if (!relFile) { return; }

    // Restores carry the full CSS name; split it back into group and leaf so
    // the token lands in the group it was deleted from.
    const grouped = new Map<string, NewJsonToken[]>();
    for (const decl of decls) {
      const original = graph.tokens.find(t => t.name === decl.name);
      const jsonPath = original?.jsonPath ?? [decl.name.replace(/^--/, '')];
      const groupPath = jsonPath.slice(0, -1).join('.');
      const list = grouped.get(groupPath) ?? [];
      list.push({
        key:   jsonPath[jsonPath.length - 1],
        value: cssValueToDtcg(decl.value, graph, decl.name),
        type:  dtcgTypeFor(decl.name, decl.value),
      });
      grouped.set(groupPath, list);
    }

    let changed = false;
    for (const [groupPath, tokens] of grouped) {
      const path = groupPath === '' ? [] : groupPath.split('.');
      changed = await this._stageJsonEdit(relFile, text => insertTokens(text, path, tokens)) || changed;
    }
    if (changed) { await this._commitStage(); }
  }

  /** JSON counterpart of _deleteToken / _deleteArray. */
  private async _deleteTokensJson(tokenNames: string[]): Promise<void> {
    const graph = await this._graph();
    const byFile = this._jsonTokensByFile(graph, tokenNames);
    if (byFile.size === 0) { return; }

    for (const [relFile, tokens] of byFile) {
      await this._stageJsonEdit(relFile, text => {
        let out = text;
        for (const token of tokens) { out = removeAtPath(out, token.jsonPath); }
        return out;
      });
    }
    await this._commitStage();

    const nameSet = new Set(tokenNames);
    const orphans = graph.tokens.filter(
      t => !nameSet.has(t.name) && t.refs.some(r => nameSet.has(r)),
    ).length;
    this._panel.webview.postMessage({
      type: 'toast',
      severity: orphans > 0 ? 'warning' : 'info',
      message: orphans > 0
        ? `Deleted ${tokenNames.length} token(s). ${orphans} token${orphans === 1 ? '' : 's'} still reference them.`
        : `Deleted ${tokenNames.length} token(s).`,
      duration: 5000,
    });
  }

  /**
   * JSON counterpart of _renameArray. A CSS array maps to a DTCG group, so the
   * whole rename is one key change plus an alias rewrite across every file —
   * far less error-prone than the CSS side's per-member rename plan.
   */
  private async _renameArrayJson(prefix: string, newPrefix: string): Promise<void> {
    const graph = await this._graph();
    const members = graph.tokens.filter(t => t.name.startsWith(`${prefix}-`));
    if (members.length === 0) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `No members of ${prefix} found — nothing renamed.`,
        duration: 5000,
      });
      return;
    }
    if (graph.tokens.some(t => t.name.startsWith(`${newPrefix}-`))) {
      this._panel.webview.postMessage({
        type: 'toast', severity: 'error',
        message: `Rename blocked — ${newPrefix} already exists.`,
        duration: 7000,
      });
      return;
    }

    // The group is whatever path prefix the members share, not the CSS name.
    const groupPath = (members[0].jsonPath ?? []).slice(0, -1);
    if (groupPath.length === 0) { this._refuse(`Renaming ${prefix}`); return; }
    // The group's own last segment is what changes, so the prefix to strip is
    // its *parent* path — passing groupPath (not groupPath + a leaf slot) is
    // what makes a nested rename like --font-h1 → --font-h2 yield "h2".
    const newKey = leafKeyFor(prefix, newPrefix, groupPath);
    const oldRef = groupPath.join('.');
    const newRef = [...groupPath.slice(0, -1), newKey].join('.');

    for (const relFile of await this._jsonFiles()) {
      await this._stageJsonEdit(relFile, text =>
        hasToken(text, groupPath)
          ? renameKey(text, groupPath, newKey)
          : rewriteAliases(text, oldRef, newRef),
      );
    }
    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Renamed array ${prefix} → ${newPrefix} (${members.length} tokens, refs updated).`,
      duration: 6000,
    });
  }

  /**
   * JSON counterpart of _addTokensToCollection: move tokens into the target
   * group. A DTCG move is remove-then-insert at the new path, staged together
   * so it stays one Undo step.
   */
  private async _addTokensToCollectionJson(tokenNames: string[], collectionId: string): Promise<void> {
    const graph = this._applyOverrides(await this._graph());
    const coll  = findSetCard(graph, collectionId);
    if (!coll || coll.tokens.length === 0) { return; }

    const anchor = this._jsonTokenIn(graph, coll.tokens[coll.tokens.length - 1].name);
    if (!anchor) { return; }
    const targetGroup = anchor.jsonPath.slice(0, -1);

    const memberNames = new Set(coll.tokens.map(t => t.name));
    const moving = tokenNames.filter(n => !memberNames.has(n));
    if (moving.length === 0) { return; }

    const byFile = this._jsonTokensByFile(graph, moving);
    const inserts: NewJsonToken[] = [];

    for (const [relFile, tokens] of byFile) {
      for (const token of tokens) {
        inserts.push({
          key:   token.jsonPath[token.jsonPath.length - 1],
          value: cssValueToDtcg(token.rawValue, graph, token.name),
          type:  token.dtcgType,
        });
      }
      await this._stageJsonEdit(relFile, text => {
        let out = text;
        for (const token of tokens) { out = removeAtPath(out, token.jsonPath); }
        return out;
      });
    }

    await this._stageJsonEdit(anchor.jsonFile, text => insertTokens(text, targetGroup, inserts));
    await this._commitStage();
    this._panel.webview.postMessage({
      type: 'toast', severity: 'success',
      message: `Moved ${inserts.length} token(s) into ${coll.label}.`,
      duration: 5000,
    });
  }

  // ── Sidecar persistence (varcanvas.meta.json) ──────────────────────────────

  private _sidecarPath(): string | undefined {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders) { return undefined; }
    return path.join(folders[0].uri.fsPath, 'varcanvas.meta.json');
  }

  /** Legacy sidecar filename, read as a fallback when the new one doesn't exist yet. */
  private _legacySidecarPath(): string | undefined {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders) { return undefined; }
    return path.join(folders[0].uri.fsPath, 'tokenflow.meta.json');
  }

  /**
   * Synchronously load tier overrides + manual collections from the sidecar.
   * Falls back to the legacy filename if the new one hasn't been written yet —
   * the legacy file is never written to again, so this migrates lazily the
   * first time `_saveSidecar()` fires.
   */
  private _loadSidecar(): void {
    const p = this._sidecarPath();
    if (!p) { return; }
    try {
      let raw: string;
      try {
        raw = fs.readFileSync(p, 'utf8');
      } catch {
        const legacy = this._legacySidecarPath();
        if (!legacy) { return; }
        raw = fs.readFileSync(legacy, 'utf8');
      }
      const parsed = JSON.parse(raw) as unknown;
      this._sidecarExtra = splitSidecar(parsed).extra;
      const meta = parsed as {
        tierOverrides?: Record<string, number>;
        typeOverrides?: Record<string, unknown>;
        collections?:   TflowCollection[];
        dissolvedCollections?: string[];
        sourceOfTruth?: string;
        sourceMode?:    string;
        activeTheme?:   string;
        excludedFiles?: string[];
        extraFiles?:    string[];
        fileOrder?:       string[];
        fileOrderMethod?: LoadOrderMethod;
        converters?:         unknown;
        dismissedConverters?: unknown;
        columns?:            unknown;
        sidebarFilesHeight?: unknown;
        expandedCollections?: unknown;
        collapsedComposites?: unknown;
        collapsedFileGroups?: unknown;
        activeVariants?:      unknown;
        pinnedTokens?:        unknown;
        unlinkedMembers?:     unknown;
        stealthMode?:         unknown;
        gitignoreAdded?:      unknown;
      };
      this._stealth             = normaliseStealth(meta);
      this._converters          = normaliseConverters(meta.converters);
      this._dismissedConverters = normaliseDismissed(meta.dismissedConverters);
      this._columns             = normaliseColumns(meta.columns);
      this._sidebarFilesHeight  = normaliseSidebarFilesHeight(meta.sidebarFilesHeight);
      this._expandedCollections = normaliseIdList(meta.expandedCollections);
      this._collapsedComposites = normaliseIdList(meta.collapsedComposites);
      this._collapsedFileGroups = normaliseIdList(meta.collapsedFileGroups);
      this._activeVariants      = normaliseIdList(meta.activeVariants);
      this._pinnedTokens        = normaliseIdList(meta.pinnedTokens);
      if (meta.tierOverrides)  { this._tierOverrides    = new Map(Object.entries(meta.tierOverrides)); }
      if (meta.typeOverrides) {
        // The old "Text" remap is the string category; anything unknown is dropped.
        this._typeOverrides = new Map(Object.entries(meta.typeOverrides).flatMap(([name, c]) => {
          const category = normaliseRemapCategory(c);
          return category ? [[name, category] as const] : [];
        }));
      }
      if (meta.collections)    { this._tflowCollections = meta.collections; }
      if (meta.dissolvedCollections) { this._dissolvedCollections = new Set(meta.dissolvedCollections); }
      this._unlinkedMembers = new Set(normaliseIdList(meta.unlinkedMembers));
      if (meta.sourceOfTruth)  { this._sourceOfTruth    = meta.sourceOfTruth; }
      if (meta.sourceMode)     { this._sourceMode       = meta.sourceMode; }
      if (meta.activeTheme)    { this._activeTheme      = meta.activeTheme; }
      if (meta.fileOrder)      { this._fileOrder         = normaliseFileOrder(meta.fileOrder); }
      if (meta.fileOrderMethod){ this._fileOrderMethod   = meta.fileOrderMethod; }
      this._fileScope = normaliseScope({ excluded: meta.excludedFiles, extra: meta.extraFiles });
    } catch { /* no sidecar yet — start fresh */ }
  }

  /** Write tier/type overrides + manual collections + dissolved collections to the sidecar. */
  private _saveSidecar(): void {
    const p = this._sidecarPath();
    if (!p) { return; }
    try {
      const meta = {
        tierOverrides: Object.fromEntries(this._tierOverrides),
        typeOverrides: Object.fromEntries(this._typeOverrides),
        collections:   this._tflowCollections,
        dissolvedCollections: Array.from(this._dissolvedCollections),
        ...(this._unlinkedMembers.size > 0 ? { unlinkedMembers: Array.from(this._unlinkedMembers) } : {}),
        ...(this._sourceOfTruth ? { sourceOfTruth: this._sourceOfTruth } : {}),
        ...(this._sourceMode    ? { sourceMode:    this._sourceMode    } : {}),
        ...(this._activeTheme   ? { activeTheme:   this._activeTheme   } : {}),
        ...(this._fileOrder.length > 0 ? { fileOrder: this._fileOrder, fileOrderMethod: this._fileOrderMethod } : {}),
        ...(this._fileScope.excluded.length > 0 ? { excludedFiles: this._fileScope.excluded } : {}),
        ...(this._fileScope.extra.length    > 0 ? { extraFiles:    this._fileScope.extra    } : {}),
        ...converterFields({ converters: this._converters, dismissed: this._dismissedConverters }),
        ...(this._columns.length > 0 ? { columns: this._columns } : {}),
        ...(this._sidebarFilesHeight !== undefined ? { sidebarFilesHeight: this._sidebarFilesHeight } : {}),
        ...foldStateFields({ expanded: this._expandedCollections, collapsed: this._collapsedComposites, groups: this._collapsedFileGroups }),
        ...(this._activeVariants.length > 0 ? { activeVariants: this._activeVariants } : {}),
        ...(this._pinnedTokens.length > 0 ? { pinnedTokens: this._pinnedTokens } : {}),
        ...stealthFields(this._stealth),
      };
      fs.writeFileSync(p, mergeSidecar(meta, this._sidecarExtra), 'utf8');
    } catch { /* ignore write errors */ }
  }

  /**
   * Turn stealth mode on or off: the comments follow the flag, and the sidecar goes in or out of the
   * `.gitignore` beside it. Comments already in the files are the project's and are left alone.
   */
  private async _setStealth(on: boolean): Promise<void> {
    if (on === this._stealth.on) { return; }
    const sidecar = this._sidecarPath();
    if (!sidecar) { return; }
    const root = path.dirname(sidecar);
    const file = path.join(root, '.gitignore');
    const toast = (severity: string, message: string) =>
      this._panel.webview.postMessage({ type: 'toast', severity, message, duration: 9000 });
    // The old sidecar name only where there is such a file: a line for one that never was is clutter.
    const names = SIDECAR_NAMES.filter((name, i) => i === 0 || fs.existsSync(path.join(root, name)));

    let changed = this._stealth.ignored;
    let unsaved = false;
    let failed = false;
    try {
      const text = fs.existsSync(file) ? await this._getCurrentText(file) ?? '' : '';
      if (on) {
        const { text: next, added } = addIgnores(text, names);
        changed = added;
        if (added.length > 0) { unsaved = await this._writeGitignore(file, next); }
      } else if (changed.length > 0) {
        unsaved = await this._writeGitignore(file, removeIgnores(text, changed));
      }
    } catch (err) {
      console.error('varcanvas: .gitignore not changed', err);
      failed = true;
    }

    // After .gitignore, so git never sees the sidecar in between.
    this._stealth = { on, ignored: on && !failed ? changed : [] };
    this._saveSidecar();

    if (failed) { toast('error', stealthMessage.failed(on, on ? names : changed)); return; }
    toast('success', on ? stealthMessage.on(changed, unsaved) : stealthMessage.off(changed, unsaved));
    if (on) {
      const tracked = await gitTracked(root, names);
      if (tracked.length > 0) { toast('warning', stealthMessage.tracked(tracked)); }
    }
  }

  /**
   * Write `.gitignore`, through the editor when it exists so an open copy does not fall out of step.
   * One with unsaved changes gets the line but is not saved for the person: returns true for that.
   */
  private async _writeGitignore(absPath: string, text: string): Promise<boolean> {
    if (!fs.existsSync(absPath)) { fs.writeFileSync(absPath, text, 'utf8'); return false; }
    const uri = vscode.Uri.file(absPath);
    const doc = await vscode.workspace.openTextDocument(uri);
    const dirty = doc.isDirty;
    const edit = new vscode.WorkspaceEdit();
    edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text);
    if (!await vscode.workspace.applyEdit(edit)) { throw new Error('edit refused'); }
    if (dirty) { return true; }
    if (!await doc.save()) { throw new Error('not saved'); }
    return false;
  }

  private _resolveFile(relPath: string): string | undefined {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders) { return undefined; }
    return path.join(folders[0].uri.fsPath, relPath);
  }

  /** Get file text: staged overlay if available, otherwise read from VS Code's TextDocument buffer. */
  private async _getCurrentText(absPath: string): Promise<string | null> {
    const staged = this._stage.getText(absPath);
    if (staged !== undefined) { return staged; }
    try {
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(absPath));
      return doc.getText();
    } catch { return null; }
  }

  /**
   * Build the token graph using staged in-memory text for any overlaid files.
   *
   * CSS only: the JSON reader is Style Dictionary, which opens files itself and
   * has no way to consult our overlay, so JSON mode reads through normally.
   */
  private async _buildGraphWithStage(): Promise<TokenGraph> {
    if (this._isJsonMode()) { return this._graph(); }
    await initColor();
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return { tokens: [], files: [], collections: [], tiers: { ...DEFAULT_TIERS }, tflowCollections: [], tierOverrides: {} };
    }
    const wsRoot = folders[0].uri.fsPath;

    const tokenMap = new Map<string, TokenEntry>();
    const files: string[] = [];

    for (const { abs, rel } of await cssParseSet(wsRoot, this._fileScope)) {
      files.push(rel);
      const staged = this._stage.getText(abs);
      if (staged !== undefined) {
        await parseCssText(staged, rel, tokenMap);
      } else {
        await parseCssFile(abs, rel, tokenMap);
      }
    }

    computeLevels(tokenMap);
    computeTypes(tokenMap);
    const load = deriveCssLoadOrder(wsRoot, files, this._sourceOfTruth, rel => {
      const abs = path.join(wsRoot, rel);
      return this._stage.getText(abs);
    });
    const cssThemes = describeCssThemes(tokenMap);

    return this._withSavedFileOrder({
      tokens:           Array.from(tokenMap.values()),
      files:            load.fileOrder,
      collections:      detectCollections(tokenMap),
      tiers:            { ...DEFAULT_TIERS },
      tflowCollections: [],
      tierOverrides:    {},
      ...(cssThemes.themes.length > 0 ? cssThemeFields(cssThemes) : {}),
      fileOrder:        load.fileOrder,
      fileOrderMethod:  load.method,
      ...(load.layers.length > 0 ? { layerOrder: load.layers } : {}),
      ...(load.imports.length > 0 ? { imports: load.imports } : {}),
    ...(load.imports.length > 0 ? { imports: load.imports } : {}),
    });
  }

  private _buildHtml(): string {
    const webview = this._panel.webview;
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'out', 'webview', 'index.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'out', 'webview', 'index.css')
    );
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src ${webview.cspSource}`,
      `font-src ${webview.cspSource}`,
      `img-src ${webview.cspSource} data:`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="${styleUri}" rel="stylesheet" />
  <title>var(anvas</title>
</head>
<body style="margin:0;padding:0;height:100vh">
  <div id="root"></div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }

  public dispose() {
    VarCanvasPanel.currentPanel = undefined;
    if (this._refreshTimer) { clearTimeout(this._refreshTimer); }
    this._panel.dispose();
    this._disposables.forEach(d => d.dispose());
  }
}

/**
 * VAR-172: cascade order for this workspace's CSS token files.
 *
 * Thin wrapper over the pure `orderKnownFiles`: all this adds is where the
 * text comes from — the staging overlay first, then an open editor's unsaved
 * buffer (VAR-182), so an unsaved edit to an `@import` is reflected, then disk.
 */
function deriveCssLoadOrder(
  wsRoot: string,
  knownFiles: string[],
  sourceOfTruth: string | undefined,
  readOverlay: (relPath: string) => string | undefined,
): { fileOrder: string[]; method: LoadOrderMethod; layers: string[]; imports: ImportEdge[] } {
  const read = (rel: string) => {
    const staged = readOverlay(rel);
    if (staged !== undefined) { return staged; }
    const abs = path.join(wsRoot, rel);
    const unsaved = unsavedText(vscode.workspace.textDocuments, abs);
    if (unsaved !== undefined) { return unsaved; }
    try { return fs.readFileSync(abs, 'utf8'); } catch { return undefined; }
  };
  // The chain from the source of truth, and any the token files start themselves.
  const starts = sourceOfTruth ? [sourceOfTruth, ...knownFiles] : knownFiles;
  return { ...orderKnownFiles(knownFiles, sourceOfTruth, read), imports: importEdges(starts, read) };
}

/**
 * The card a structural operation should act on (VAR-168).
 *
 * A set now shows one card per scope, so a click can arrive carrying a themed
 * id like `--blue@dark`. Moving tokens into a set, ungrouping it or deleting
 * it are operations on the SET, not on one theme's values — so a themed id
 * resolves to the base card. Only value edits and reordering, which really do
 * belong to a single declaration, stay scope-specific.
 */
/** A recorded edit to a set member: each file's text before and after, and the membership it changed. */
interface FileOp {
  files: Array<{ absPath: string; before: string; after: string }>;
  /** The token it unlinked from its set. */
  unlinked?: string;
}

function findSetCard(graph: TokenGraph, collectionId: string): CollectionEntry | undefined {
  const exact = graph.collections.find(c => c.id === collectionId);
  if (!exact?.theme) { return exact; }
  return graph.collections.find(c => c.prefix === exact.prefix && !c.theme) ?? exact;
}

/** The graph fields that describe a CSS project's themes. */
function cssThemeFields(t: ReturnType<typeof describeCssThemes>) {
  return {
    themes:    t.themes,
    themeInfo: t.themeInfo,
    ...(t.defaultTheme ? { defaultTheme: t.defaultTheme } : {}),
  };
}

// ── CSS Parsing ───────────────────────────────────────────────────────────

async function parseCssFile(
  filePath: string,
  relPath: string,
  tokenMap: Map<string, TokenEntry>,
): Promise<void> {
  // VAR-182: an unsaved canvas edit lives in the editor buffer, not on disk.
  let source = unsavedText(vscode.workspace.textDocuments, filePath);
  if (source === undefined) {
    try { source = fs.readFileSync(filePath, 'utf8'); } catch { return; }
  }
  await parseCssText(source, relPath, tokenMap);
}

const SIDECAR_NAMES = ['varcanvas.meta.json', 'tokenflow.meta.json'];

/**
 * Which of `names` git tracks in `root`. Asked of the git that VS Code's own Git extension found, by its full
 * path, so nothing in the workspace can stand in for it. No git, or no repository, is none.
 */
async function gitTracked(root: string, names: readonly string[]): Promise<string[]> {
  try {
    const ext = vscode.extensions.getExtension<{ getAPI(version: 1): { git: { path: string } } }>('vscode.git');
    const git = ext ? (ext.isActive ? ext.exports : await ext.activate()).getAPI(1).git.path : undefined;
    if (!git) { return []; }
    const out = await new Promise<string>((resolve, reject) =>
      execFile(git, ['ls-files', '--', ...names], { cwd: root, timeout: 5000 }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
    return out.split(/\r?\n/).filter(Boolean);
  } catch { return []; }
}

/** How long a file change waits for others before the graph is rebuilt (ms). */
const REFRESH_DELAY_MS = 150;
const EXCLUDE_GLOB = '{**/node_modules/**,**/build/**,**/dist/**,**/out/**}';

/**
 * Read tier labels, curated collections and tier overrides from var(anvas's own
 * `$extensions` block, wherever it happens to live.
 *
 * Given candidate files rather than a hardcoded `**\/*.tokens.json` glob: a real
 * Style Dictionary project names its files `colour-light.json`, `button.json`
 * and so on, and matched none of the old pattern.
 */
async function hydrateDtcgMeta(candidateUris: vscode.Uri[]): Promise<{
  tiers: Record<string, string>;
  tflowCollections: TflowCollection[];
  tierOverrides: Record<string, number>;
}> {
  const result = {
    tiers: { ...DEFAULT_TIERS },
    tflowCollections: [] as TflowCollection[],
    tierOverrides: {} as Record<string, number>,
  };

  for (const uri of candidateUris) {
    try {
      const doc  = JSON.parse(fs.readFileSync(uri.fsPath, 'utf8')) as DtcgGroup;
      const meta = readDtcgMeta(doc);
      if (!meta) { continue; }
      if (Object.keys(meta.tiers).length > 0) { result.tiers = meta.tiers; }
      result.tflowCollections = meta.collections;
      if (meta.overrides) { result.tierOverrides = { ...meta.overrides }; }
      break; // first file carrying var(anvas metadata wins
    } catch { /* skip malformed files */ }
  }

  return result;
}

/**
 * The stylesheets to parse: found by glob, then corrected by the user's file
 * scope (VAR-75). A manually added path can go stale — the file deleted or
 * renamed since — so extras are checked against disk here, not trusted.
 */
async function cssParseSet(wsRoot: string, scope: FileScope): Promise<Array<{ abs: string; rel: string }>> {
  const uris = await vscode.workspace.findFiles('**/*.css', EXCLUDE_GLOB);
  const discovered = uris.map(uri => toWorkspaceRelative(uri.fsPath, wsRoot));
  const live = { ...scope, extra: scope.extra.filter(f => fs.existsSync(path.join(wsRoot, f))) };
  return applyFileScope(discovered, live, 'css').map(rel => ({ abs: path.join(wsRoot, rel), rel }));
}

async function buildCssTokenGraph(scope: FileScope = EMPTY_FILE_SCOPE, sourceOfTruth?: string): Promise<TokenGraph> {
  await initColor(); // lazy-load culori/fn and register modeRgb + modeOklch
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    return { tokens: [], files: [], collections: [], tiers: { ...DEFAULT_TIERS }, tflowCollections: [], tierOverrides: {} };
  }
  const wsRoot = folders[0].uri.fsPath;

  const tokenMap = new Map<string, TokenEntry>();
  const files: string[] = [];

  for (const { abs, rel } of await cssParseSet(wsRoot, scope)) {
    files.push(rel);
    await parseCssFile(abs, rel, tokenMap);
  }

  // Single-pass DFS level resolution with cycle detection
  computeLevels(tokenMap);
  computeTypes(tokenMap);

  const meta = await hydrateDtcgMeta(await vscode.workspace.findFiles('**/*.json', EXCLUDE_GLOB));
  const load = deriveCssLoadOrder(wsRoot, files, sourceOfTruth, () => undefined);
  const cssThemes = describeCssThemes(tokenMap);

  return {
    tokens:      Array.from(tokenMap.values()),
    files:       load.fileOrder,
    collections: detectCollections(tokenMap),
    sourceMode:  'css',
    ...(cssThemes.themes.length > 0 ? cssThemeFields(cssThemes) : {}),
    fileOrder:       load.fileOrder,
    fileOrderMethod: load.method,
    ...(load.layers.length > 0 ? { layerOrder: load.layers } : {}),
    ...(load.imports.length > 0 ? { imports: load.imports } : {}),
    ...meta,
  };
}

// ── JSON (DTCG) source of truth ───────────────────────────────────────────

/**
 * Work out which Style Dictionary builds to read, without executing any project
 * code: explicit settings first, then a static scan of the project's config,
 * then a structural sweep for files that look like DTCG token files.
 */
/**
 * Read a `varcanvas.tokens.*` setting, falling back to the legacy
 * `tokenator.tokens.*` name if the user hasn't set the new one. `.get()` alone
 * can't tell "not set" from "set to the schema default", so this checks
 * `.inspect()` to see whether the user actually touched either namespace.
 */
function resolveSetting<T>(key: string): T | undefined {
  const isSet = (i?: { globalValue?: T; workspaceValue?: T; workspaceFolderValue?: T }) =>
    !!i && (i.globalValue !== undefined || i.workspaceValue !== undefined || i.workspaceFolderValue !== undefined);

  const next = vscode.workspace.getConfiguration('varcanvas').inspect<T>(key);
  if (isSet(next)) { return vscode.workspace.getConfiguration('varcanvas').get<T>(key); }

  const legacy = vscode.workspace.getConfiguration('tokenator').inspect<T>(key);
  if (isSet(legacy)) { return vscode.workspace.getConfiguration('tokenator').get<T>(key); }

  return next?.defaultValue;
}

export async function discoverBuilds(wsRoot: string): Promise<SdBuild[]> {
  const scanned: SdBuild[] = [];
  const configUris = await vscode.workspace.findFiles(
    `**/{${SD_CONFIG_NAMES.join(',')}}`,
    EXCLUDE_GLOB,
  );
  for (const uri of configUris) {
    try {
      const found = scanSdConfig(fs.readFileSync(uri.fsPath, 'utf8'), path.dirname(uri.fsPath));
      if (found.length > 0) { scanned.push(...found); break; }
    } catch { /* unreadable config — fall through to the next candidate */ }
  }

  // Only pay for the structural sweep if nothing better turned up.
  let fallbackGlobs: string[] = [];
  if (scanned.length === 0) {
    const jsonUris = await vscode.workspace.findFiles('**/*.json', EXCLUDE_GLOB, 4000);
    const tokenFiles: string[] = [];
    for (const uri of jsonUris) {
      if (path.basename(uri.fsPath) === 'package.json') { continue; }
      try {
        if (looksLikeTokenFile(fs.readFileSync(uri.fsPath, 'utf8'))) { tokenFiles.push(uri.fsPath); }
      } catch { /* skip */ }
    }
    fallbackGlobs = globsFromTokenFiles(tokenFiles);
  }

  return resolveBuilds({
    settingsBuilds:     resolveSetting<SdBuild[]>('tokens.builds'),
    settingsSource:     resolveSetting<string[]>('tokens.source')?.map(g => absolutizeGlob(g, wsRoot)),
    settingsTransforms: resolveSetting<string[]>('tokens.transforms'),
    settingsPrefix:     resolveSetting<string>('tokens.prefix'),
    scanned,
    fallbackGlobs,
  });
}

function absolutizeGlob(glob: string, wsRoot: string): string {
  return path.isAbsolute(glob) ? glob : path.join(wsRoot, glob);
}

/**
 * Build the graph from DTCG JSON — the source of truth in JSON mode — rather
 * than from the CSS Style Dictionary compiles out of it. Editing generated CSS
 * is what made every JSON-mode change vanish on the next build.
 */
async function buildJsonTokenGraph(
  activeTheme?: string,
  cachedBuilds?: SdBuild[],
  scope: FileScope = EMPTY_FILE_SCOPE,
): Promise<TokenGraph> {
  await initColor();
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    return { tokens: [], files: [], collections: [], tiers: { ...DEFAULT_TIERS }, tflowCollections: [], tierOverrides: {}, sourceMode: 'json' };
  }
  const wsRoot = folders[0].uri.fsPath;

  // File scope (VAR-75): manually added files join the base build's sources, and
  // excluded files are dropped *before* levels are computed — a token that
  // references one then reads as unresolved instead of dangling on the canvas.
  const builds = withExtraSources(cachedBuilds ?? await discoverBuilds(wsRoot), scope.extra, wsRoot);
  const raw    = await readTokensViaSd(builds, { workspaceRoot: wsRoot });
  const excluded = new Set(scope.excluded);
  const read   = {
    ...raw,
    tokens: dropExcludedTokens(raw.tokens, scope),
    files:  raw.files.filter(f => !excluded.has(f)),
  };
  const diagnostics = [...read.diagnostics];

  // Levels and types are resolved per theme. A themed file overrides a handful
  // of tokens and inherits the rest, so each theme resolves against the base
  // build's tokens with its own declarations layered on top — otherwise every
  // dark token would look like a primitive, its reference target being absent.
  const byTheme = new Map<string, JsonTokenEntry[]>();
  for (const token of read.tokens) {
    const list = byTheme.get(token.theme) ?? [];
    list.push(token);
    byTheme.set(token.theme, list);
  }

  // The base is the build that writes the default scheme (`:root`), judged by
  // themeInference — config order only when nothing else says. Every other
  // theme resolves against it.
  const themeInfo = inferJsonThemes(
    builds.filter(b => read.themes.includes(b.id))
      .map(b => ({ id: b.id, selector: b.selector, destination: b.destination })),
  );
  const baseTheme = themeInfo.find(t => t.isDefault)?.id ?? read.themes[0];
  // Levels, types and one card per (set, theme) — see `resolveThemedTokens`.
  const { tokens, collections } = resolveThemedTokens(byTheme, baseTheme);

  const resolvedTheme = activeTheme && read.themes.includes(activeTheme) ? activeTheme : baseTheme;
  const meta = await hydrateDtcgMeta(read.files.map(f => vscode.Uri.file(path.join(wsRoot, f))));

  // Verification only: compare against whatever CSS the project has already
  // compiled. A poor overlap means the transform config was misread, and a
  // wrong graph is worse than a warned-about one.
  diagnostics.push(...await crossCheckAgainstCss(read.tokens, wsRoot));

  // The order the config compiles the files in, which is what "source order" means.
  const load = orderFilesBySources(builds, read.files, wsRoot);

  return {
    tokens,
    files:       load.fileOrder,
    fileOrder:   load.fileOrder,
    fileOrderMethod: load.method,
    collections,
    themes:      read.themes,
    themeInfo,
    defaultTheme: baseTheme,
    activeTheme: resolvedTheme,
    sourceMode:  'json',
    diagnostics,
    ...meta,
  };
}

/**
 * Intersect the names the reader produced with the custom properties in any
 * already-compiled CSS. Read-only — this never writes CSS in JSON mode.
 */
async function crossCheckAgainstCss(tokens: JsonTokenEntry[], wsRoot: string): Promise<string[]> {
  if (tokens.length === 0) { return []; }

  const cssUris = await vscode.workspace.findFiles('**/*.css', EXCLUDE_GLOB, 200);
  if (cssUris.length === 0) { return []; }

  const declared = new Set<string>();
  for (const uri of cssUris) {
    try {
      const text = fs.readFileSync(uri.fsPath, 'utf8');
      for (const m of text.matchAll(/^\s*(--[\w-]+)\s*:/gm)) { declared.add(m[1]); }
    } catch { /* skip */ }
  }
  if (declared.size === 0) { return []; }

  const fromJson = new Set(tokens.map(t => t.name));
  const matched  = [...fromJson].filter(n => declared.has(n)).length;
  const ratio    = matched / fromJson.size;
  if (ratio >= 0.5) { return []; }

  const missing = [...fromJson].filter(n => !declared.has(n)).slice(0, 3);
  return [
    `Only ${Math.round(ratio * 100)}% of token names match the compiled CSS ` +
    `(e.g. ${missing.join(', ')}). The transform pipeline was probably misdetected — ` +
    `set varcanvas.tokens.transforms or varcanvas.tokens.prefix to match your config.`,
  ];
}

/** Dispatch to the reader that owns this workspace's source of truth. */
async function buildTokenGraph(
  mode?: string,
  activeTheme?: string,
  cachedBuilds?: SdBuild[],
  scope: FileScope = EMPTY_FILE_SCOPE,
  sourceOfTruth?: string,
): Promise<TokenGraph> {
  return mode === 'json'
    ? buildJsonTokenGraph(activeTheme, cachedBuilds, scope)
    : buildCssTokenGraph(scope, sourceOfTruth);
}
