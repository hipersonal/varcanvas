import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Connection, Node } from '@xyflow/react';
import { ALargeSmall, Blend, Palette, Repeat, Ruler, Sigma, Square, SwatchBook } from 'lucide-react';
import { Menu, type MenuSection } from '@varcanvas/ui/components/Menu';
import { Modal, ModalFooter } from '@varcanvas/ui/components/Modal';
import { ToastContainer, useToast } from '@varcanvas/ui/components/Toast';
import { FloatingToolbar } from '@varcanvas/ui/components/FloatingToolbar';
import { Header } from '@varcanvas/ui/components/Header';
import { PreferencesModal } from '@varcanvas/ui/components/PreferencesModal';
import { GripHandle } from '@varcanvas/ui/components/GripHandle';
import { PREVIEW_PANEL_WIDTH, TokenPreviewPanel, previewWidthAfter } from '@varcanvas/ui/components/TokenPreviewPanel';
import type { TokenNodeData } from '@varcanvas/ui/components/VarCanvasNode';
import type { CollectionNodeData } from '@varcanvas/ui/components/CollectionNode';
import { referenceLink } from '@varcanvas/ui/utils/referenceCopy';
import { Sidebar, type SidebarCategory } from '@varcanvas/ui/components/Sidebar';
import type { CategoryId } from '@varcanvas/ui/utils/categories';
import type { SortMode, TokenGraph } from '@varcanvas/ui/types';
import { sidebarCopy } from '@varcanvas/ui/utils/sidebarCopy';
import { useSidebarLayout } from '@varcanvas/ui/utils/sidebarLayout';
import { useChipSearch } from '@varcanvas/ui/utils/useChipSearch';
import { clampMaxZoom, maxZoomScale } from '@varcanvas/ui/utils/zoomPreference';
import { colorModifierCopy } from '@varcanvas/ui/utils/colorModifierCopy';
import { PROTOCOL_VERSION, type Edit, type GeneratorRecord } from '../shared/protocol';
import { insideFigma, onMainMessage, sendToMain } from './bridge';
import { pluginCopy } from './copy';
import { graphToCanvas } from './graphToCanvas';
import { categoryCounts, FIGMA_CATEGORIES, REMAP_TARGETS, selectFigmaCategory } from './figmaCategories';
import { PluginCanvas } from './PluginCanvas';
import { ResizeHandle } from './ResizeHandle';
import { HelpModal } from './HelpModal';
import { NewCollectionModal } from './NewCollectionModal';
import { NewVariableModal } from './NewVariableModal';
import { useChainFilter } from './useChainFilter';
import { setKindOf, useGenerators } from './useGenerators';
import { useFigmaTheme } from './theme';

/** The sidebar's rows: Figma's variable types, with Sets under Color. */
/** The sidebar's width in the Plugin Mockup frames: room for each category's name and its count. */
const SIDEBAR_WIDTH = 164;

const CATEGORY_ROWS: SidebarCategory[] = FIGMA_CATEGORIES.map(c => ({ id: c.id, label: c.label, ...(c.parent ? { parent: c.parent } : {}) }));

/** What the file has told the UI so far. */
type FileState =
  | { kind: 'reading' }
  | { kind: 'graph'; graph: TokenGraph }
  | { kind: 'failed'; message: string };

const NO_IDS: ReadonlySet<string> = new Set();
const NO_GENERATORS: Readonly<Record<string, GeneratorRecord>> = {};
const MENU_ICON = { size: 14, strokeWidth: 1.5 };

/** The sidebar's icon for each type a variable can be remapped to. */
const REMAP_ICONS: Partial<Record<CategoryId, React.ReactNode>> = {
  color:     <SwatchBook size={14} strokeWidth={1.5} />,
  numerical: <Sigma size={14} strokeWidth={1.5} />,
  string:    <ALargeSmall size={14} strokeWidth={1.5} />,
};

export function App() {
  // The header's switch can override Figma's theme; left on System, the plugin follows it.
  const figmaTheme = useFigmaTheme();
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>('system');
  const theme = themeMode === 'system' ? figmaTheme : themeMode;
  const [helpOpen, setHelpOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  // Maximum zoom, in percent: remembered per user by the main thread, which hands it over with `init`.
  const [maxZoom, setMaxZoomState] = useState(() => clampMaxZoom(undefined));
  const setMaxZoom = useCallback((percent: number) => {
    const next = clampMaxZoom(percent);
    setMaxZoomState(next);
    sendToMain({ type: 'savePreferences', preferences: { maxZoom: next } });
  }, []);
  const [fileName, setFileName] = useState<string | undefined>();
  const [file, setFile] = useState<FileState>({ kind: 'reading' });
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const { toasts, show: showToast, dismiss: dismissToast } = useToast();
  // The right-click menu: of a card (`name`) or of a set's card (`set`, its id).
  const [menu, setMenu] = useState<{ x: number; y: number; name?: string; set?: string } | null>(null);
  // The + menu of what to create: from the header, or from a column's button (`collection`).
  const [createMenu, setCreateMenu] = useState<{ x: number; y: number; collection?: string } | null>(null);
  const [generators, setGenerators] = useState<Readonly<Record<string, GeneratorRecord>>>(NO_GENERATORS);
  const [confirm, setConfirm] = useState<{ name: string; dependents: string[] } | null>(null);
  // Making a variable: from the footer (no collection chosen) or from a column's button (that one).
  const [creating, setCreating] = useState<{ collection?: string } | null>(null);
  const [creatingCollection, setCreatingCollection] = useState(false);
  // How each column is sorted. Only how it is drawn: the Plugin API cannot reorder variables (VAR-211).
  const [sorts, setSorts] = useState<Readonly<Record<string, SortMode>>>({});
  // The columns folded to a strip, by collection name. Only how it is drawn, as sorting is.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const onToggleColumn = useCallback((collection: string) => setCollapsed(prev => {
    const next = new Set(prev);
    if (!next.delete(collection)) { next.add(collection); }
    return next;
  }), []);
  const onSort = useCallback((collection: string, mode: SortMode) => setSorts(prev => ({ ...prev, [collection]: mode })), []);
  // The same keyword search as the VS Code app: chips filter, combined with OR.
  const { field: searchField, terms } = useChipSearch();
  // The categories picked: Figma's variable types. One at a time, or several with Cmd/Ctrl.
  const [categories, setCategories] = useState<ReadonlySet<CategoryId>>(new Set());
  const onCategoryClick = useCallback((id: CategoryId, additive: boolean) => setCategories(prev => selectFigmaCategory(prev, id, additive)), []);
  // The cards selected on the canvas: what Highlight Token Chain isolates.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(NO_IDS);
  const onSelectionChange = useCallback((ids: string[]) => {
    setSelectedIds(prev => (prev.size === ids.length && ids.every(id => prev.has(id)) ? prev : new Set(ids)));
  }, []);
  // The panel on the right (as in the VS Code app): what the one selected card is. Closed, it stays closed
  // until the selection changes.
  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : undefined;
  const [panelClosedFor, setPanelClosedFor] = useState<string | undefined>();
  useEffect(() => { setPanelClosedFor(prev => (prev === selectedId ? prev : undefined)); }, [selectedId]);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [panelWidth, setPanelWidth] = useState<number>(PREVIEW_PANEL_WIDTH.initial);
  // A step of the panel's link chain asks the canvas to pan to its card.
  const [focus, setFocus] = useState<{ name: string; n: number } | undefined>();
  const onFocusToken = useCallback((name: string) => setFocus(prev => ({ name, n: (prev?.n ?? 0) + 1 })), []);
  const chainFilter = useChainFilter(selectedIds, showToast);
  const { chain } = chainFilter;
  // The view is framed on what a filter leaves, and only when the filter changes, not when the file does.
  // Hiding the ghosts leaves the isolated cards, so a change of isolation frames them too.
  const isolatedKey = chain?.hideGhosts ? [...chain.seeds].sort().join('\u0000') : '';
  // Empty when nothing is filtered: the canvas then goes back to where it opened.
  const filterKey = useMemo(
    () => (terms.length === 0 && categories.size === 0 && !isolatedKey
      ? ''
      : `${terms.join('\u0000')}\u0001${[...categories].sort().join('\u0000')}\u0002${isolatedKey}`),
    [terms, categories, isolatedKey],
  );

  useEffect(() => {
    const off = onMainMessage(m => {
      if (m.type === 'init') {
        setFileName(m.fileName);
        if (m.preferences?.maxZoom !== undefined) { setMaxZoomState(clampMaxZoom(m.preferences.maxZoom)); }
      }
      else if (m.type === 'graph') {
        setFile({ kind: 'graph', graph: m.graph as unknown as TokenGraph });
        setGenerators(m.generators ?? NO_GENERATORS);
      }
      else if (m.type === 'readFailed') { setFile({ kind: 'failed', message: m.message }); }
      else if (m.type === 'editFailed') { showToast({ severity: 'warning', message: m.message, duration: 6000 }); }
    });
    sendToMain({ type: 'ready', protocol: PROTOCOL_VERSION });
    return off;
  }, [showToast]);

  const onToggle = useCallback((id: string) => {
    setExpanded(prev => { const next = new Set(prev); if (next.has(id)) { next.delete(id); } else { next.add(id); } return next; });
  }, []);

  const graph  = file.kind === 'graph' ? file.graph : undefined;
  const sidebar = useSidebarLayout(SIDEBAR_WIDTH);
  // Each category with how many the file holds; the sample shown outside Figma has no badges.
  const categoryRows = useMemo(() => {
    if (!graph) { return CATEGORY_ROWS; }
    const counts = categoryCounts(graph);
    return CATEGORY_ROWS.map(r => ({ ...r, count: counts.get(r.id) ?? 0 }));
  }, [graph]);

  // The graph is replaced whenever the file changes. What the person has opened stays opened,
  // except a set that is gone: its id would otherwise be waiting for one that returns.
  useEffect(() => {
    if (!graph) { return; }
    const live = new Set(graph.collections.map(c => c.id));
    setExpanded(prev => {
      const next = new Set([...prev].filter(id => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [graph]);
  const inFigma = insideFigma();
  // Edits go to the file, so there is nothing to edit outside Figma: the preview is read-only.
  const sendEdit = useCallback((edit: Edit) => sendToMain({ type: 'edit', edit }), []);
  const onEdit = inFigma ? sendEdit : undefined;
  const onNewToken = useMemo(
    () => (onEdit ? (collection: string, at: { x: number; y: number }) => setCreateMenu({ ...at, collection }) : undefined),
    [onEdit],
  );
  const generate = useGenerators({ graph, generators, sendEdit, theme });
  const onNewCollection = useMemo(() => (onEdit ? () => setCreatingCollection(true) : undefined), [onEdit]);
  const canvas = useMemo(
    () => (graph ? graphToCanvas(graph, { expanded, onToggle, onEdit, search: terms, categories, onNewToken, onNewCollection, sorts, onSort, collapsed, onToggleColumn, theme, chain }) : undefined),
    [graph, expanded, onToggle, onEdit, terms, categories, onNewToken, onNewCollection, sorts, onSort, collapsed, onToggleColumn, theme, chain],
  );

  const selectedNode = selectedId && selectedId !== panelClosedFor ? canvas?.nodes.find(n => n.id === selectedId) : undefined;
  const panelToken = selectedNode?.type === 'tokenNode' ? selectedNode.data as TokenNodeData : undefined;
  const panelSet = selectedNode?.type === 'collectionNode' ? selectedNode.data as CollectionNodeData : undefined;
  const onFocusMissed = useCallback((name: string) => {
    showToast({ severity: 'info', message: referenceLink.notShown(canvas?.pathOf(name) ?? name), duration: 4000 });
  }, [canvas, showToast]);

  const onConnect = useCallback((c: Connection) => {
    const edit = canvas?.link(c);
    if (edit) { sendEdit(edit); }
  }, [canvas, sendEdit]);

  /** Delete a variable; first ask when other variables link to it, since they will be left with nothing. */
  const askDelete = useCallback((name: string) => {
    const dependents = canvas?.dependents(name) ?? [];
    if (dependents.length > 0) { setConfirm({ name, dependents }); } else { sendEdit({ kind: 'delete', names: [name] }); }
  }, [canvas, sendEdit]);

  const menuSections = useMemo((): MenuSection[] => {
    if (!menu) { return []; }
    if (menu.set) {
      // A set's card: make it again, as the VS Code app does.
      const set = graph?.collections.find(c => c.id === menu.set);
      const kind = set ? setKindOf(set) : undefined;
      if (!set || !kind) { return []; }
      const n = set.tokens.length;
      return [{ items: [{
        id: `regenerate-${kind}`, icon: kind === 'shades' ? <Palette {...MENU_ICON} /> : <Ruler {...MENU_ICON} />,
        label: kind === 'shades' ? pluginCopy.regenerateShades(n) : pluginCopy.regenerateSpacing(n),
        onClick: () => generate.open.regenerate(set.id),
      }] }];
    }
    if (!menu.name) { return []; }
    const name = menu.name;
    const current = canvas?.categoryOf(name);
    return [
      { items: [{ id: 'duplicate', label: pluginCopy.duplicate, onClick: () => sendEdit({ kind: 'duplicate', name }) }] },
      {
        header: pluginCopy.typeHeader,
        items: [{
          id: 'remap-as', label: pluginCopy.remapAs, icon: <Repeat size={14} strokeWidth={1.5} />,
          submenu: REMAP_TARGETS.map(({ id, label, type }) => ({
            id: `remap-as-${id}`, label, icon: REMAP_ICONS[id],
            selected: current === id, disabled: current === id,
            onClick: () => sendEdit({ kind: 'remap', name, to: type }),
          })),
        }],
      },
      { items: [{ id: 'delete', label: pluginCopy.delete, danger: true, onClick: () => askDelete(name) }] },
    ];
  }, [menu, canvas, graph, sendEdit, askDelete, generate.open]);

  // What + can make, as the VS Code app's menu has it: a variable, or what Figma has no way to make.
  const createSections = useMemo((): MenuSection[] => {
    if (!createMenu) { return []; }
    const { collection } = createMenu;
    return [{
      ...(collection ? { header: pluginCopy.createIn(collection) } : {}),
      items: [
        { id: 'single-token', label: pluginCopy.singleVariable, description: pluginCopy.singleVariableHint, icon: <Square {...MENU_ICON} />,
          onClick: () => setCreating({ ...(collection ? { collection } : {}) }) },
        { id: 'color-modifier-token', label: colorModifierCopy.menuLabel, description: pluginCopy.modifierHint, icon: <Blend {...MENU_ICON} />,
          onClick: () => generate.open.modifier(collection) },
        { id: 'generate-colour-shades', label: pluginCopy.generateShades, description: pluginCopy.generateShadesHint, icon: <Palette {...MENU_ICON} />,
          onClick: () => generate.open.shades(collection) },
        { id: 'generate-spacing-set', label: pluginCopy.generateSpacing, description: pluginCopy.generateSpacingHint, icon: <Ruler {...MENU_ICON} />,
          onClick: () => generate.open.spacing(collection) },
      ],
    }];
  }, [createMenu, generate.open]);
  const notes   = graph?.diagnostics ?? [];

  // Outside Figma (`npm run dev:ui`) nothing answers, so the canvas shows its sample.
  const message =
    inFigma && file.kind === 'reading' ? pluginCopy.reading
    : file.kind === 'failed'           ? pluginCopy.readFailed(file.message)
    // Outside Figma nothing can be created, so a file with no collections has nothing to draw. In Figma
    // it still has the "Create Collection" button.
    : canvas && canvas.nodes.length === 0 ? (terms.length > 0 || categories.size > 0 ? pluginCopy.noMatches : pluginCopy.empty)
    : undefined;

  return (
    <div
      data-theme={theme}
      style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--surface-app)' }}
    >
      <Header
        id="ta-header"
        searchQuery={searchField.query}
        onSearchChange={searchField.onChange}
        searchChips={searchField.chips}
        onRemoveChip={searchField.onRemoveChip}
        onPopChip={searchField.onPopChip}
        onClearChips={searchField.onClearChips}
        themeMode={themeMode}
        onThemeModeChange={setThemeMode}
        // A file with no collection has nowhere to put a variable: the first thing to add is a collection.
        onAddClick={e => (graph && graph.files.length === 0 ? setCreatingCollection(true) : setCreateMenu({ x: e.clientX, y: e.clientY }))}
        addDisabled={!graph || !onEdit}
        onHelpClick={() => setHelpOpen(true)}
        onPreferencesClick={() => setPreferencesOpen(true)}
      />
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      {/* The categories, and no files: a Figma file is the one file. */}
      <Sidebar
        width={sidebar.width} collapsed={sidebar.collapsed} onToggleCollapsed={sidebar.toggle}
        categories={categoryRows} activeCategories={categories} onCategoryClick={onCategoryClick}
      />
      <GripHandle label={sidebarCopy.resize} onResizeStart={sidebar.grip.onResizeStart} onResize={sidebar.grip.onResize} />
      <main style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative' }}>
        {message
          ? <p role="status" style={{ margin: 0, padding: 'var(--space2-32)', color: 'var(--text-secondary)' }}>{message}</p>
          // Keyed so the view fits the real graph when it replaces the sample, and then stays where the person put it.
          : <PluginCanvas
              key={canvas ? 'graph' : 'sample'}
              {...(canvas ? { nodes: canvas.nodes, edges: canvas.edges } : { search: terms, categories, chain })}
              filterKey={filterKey}
              maxZoom={maxZoomScale(maxZoom)}
              onSelectionChange={onSelectionChange}
              focus={focus}
              onFocusMissed={onFocusMissed}
              toolbar={(
                <FloatingToolbar
                  highlightDeps={chainFilter.highlightDeps}
                  onHighlightDepsChange={chainFilter.onHighlightChange}
                  isolationLocked={chainFilter.locked}
                  hideGhosts={chainFilter.hideGhosts}
                  onHideGhostsChange={chainFilter.onHideGhostsChange}
                />
              )}
              onConnect={onEdit ? onConnect : undefined}
              onNodeContextMenu={onEdit ? (e: React.MouseEvent, node: Node) => {
                // A card is a variable, with its own menu; a set's card has one to make the set again.
                if (node.type === 'collectionNode') { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, set: node.id }); return; }
                const name = (node.data as { name?: string; variantOf?: string }).variantOf ?? (node.type === 'tokenNode' ? node.id : undefined);
                if (name) { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, name }); }
              } : undefined}
            />}
      </main>
      {(panelToken || panelSet) && canvas && (
        <>
          <GripHandle label={pluginCopy.resizePanel} onResize={delta => setPanelWidth(w => previewWidthAfter(w, delta))} />
          <TokenPreviewPanel
            {...(panelToken ? { token: panelToken } : {})}
            {...(panelSet ? { collection: panelSet } : {})}
            allTokens={canvas.variables()}
            collapsed={panelCollapsed}
            expandedWidth={panelWidth}
            onToggleCollapse={() => setPanelCollapsed(c => !c)}
            onClose={() => setPanelClosedFor(selectedId)}
            onFocusToken={onFocusToken}
            // A variable has no file or line; what it has is the chain of links its value comes through.
            showSource={false}
            linkChain
          />
        </>
      )}
      </div>
      <footer style={{
        display: 'flex', gap: 'var(--space2-16)', alignItems: 'center', flexShrink: 0,
        // The right end is left clear for the resize handle.
        height: 'var(--statusbar-height)', padding: '0 var(--space2-32) 0 var(--space2-16)',
        background: 'var(--statusbar-bg)', color: 'var(--statusbar-text)',
        fontSize: 12,
      }}>
        <span>{graph ? pluginCopy.summary(new Set(graph.tokens.map(t => t.name)).size) : !inFigma ? pluginCopy.sample : ''}</span>
        {graph && onEdit && (
          <button type="button" onClick={() => setCreating({})} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}>
            {pluginCopy.newVariable}
          </button>
        )}
        {notes.length > 0 && <span title={pluginCopy.notesTitle(notes)}>{pluginCopy.notes(notes.length)}</span>}
        <span style={{ marginLeft: 'auto', color: 'var(--statusbar-text-muted)' }}>
          {inFigma && fileName ? pluginCopy.inFile(fileName) : pluginCopy.outsideFigma}
        </span>
      </footer>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} theme={theme} />
      <PreferencesModal open={preferencesOpen} onClose={() => setPreferencesOpen(false)} theme={theme} maxZoom={maxZoom} onMaxZoomChange={setMaxZoom} />

      {inFigma && <ResizeHandle onResize={(width, height) => sendToMain({ type: 'resize', width, height })} />}

      <Menu open={menu !== null} sections={menuSections} onClose={() => setMenu(null)} position={menu ? { x: menu.x, y: menu.y } : undefined} theme={theme} />
      <Menu
        open={createMenu !== null} sections={createSections} onClose={() => setCreateMenu(null)}
        position={createMenu ? { x: createMenu.x, y: createMenu.y } : undefined} theme={theme} minWidth={260}
      />
      {generate.modals}

      <Modal
        open={confirm !== null} onClose={() => setConfirm(null)} theme={theme}
        title={confirm && canvas ? pluginCopy.deleteTitle(canvas.pathOf(confirm.name)) : ''}
        footer={<ModalFooter
          onCancel={() => setConfirm(null)} confirmLabel={pluginCopy.delete}
          onConfirm={() => { if (confirm) { sendEdit({ kind: 'delete', names: [confirm.name] }); } setConfirm(null); }}
        />}
      >
        <p style={{ margin: 0, color: 'var(--text-primary)' }}>{confirm && canvas ? pluginCopy.deleteBody(confirm.dependents.map(canvas.pathOf)) : ''}</p>
      </Modal>

      <NewVariableModal
        open={creating !== null} onClose={() => setCreating(null)} theme={theme}
        collections={graph?.files ?? []} collection={creating?.collection}
        onCreate={(name, value, collection) => { sendEdit({ kind: 'create', name, value, ...(collection ? { collection } : {}) }); setCreating(null); }}
      />

      <NewCollectionModal
        open={creatingCollection} onClose={() => setCreatingCollection(false)} theme={theme}
        onCreate={name => { sendEdit({ kind: 'createCollection', name }); setCreatingCollection(false); }}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} theme={theme} />
    </div>
  );
}
