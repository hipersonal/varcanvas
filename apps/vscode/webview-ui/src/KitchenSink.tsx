// KitchenSink.tsx — Developer UI specimen page
// Access: add ?sink to the dev-server URL  (e.g. http://localhost:5173/?sink)
// Never exposed to end users.

import { useState, useRef } from 'react';
import { VERSION } from './version';
import { ReactFlow, type Node, type Edge, ReactFlowProvider, Background, BackgroundVariant } from '@xyflow/react';

// ── Import from the central barrel ────────────────────────────────────────
import {
  Header, StatusBar, BottomBar, FloatingToolbar, LayoutSwitch,
  Sidebar, SidebarBtn,
  GripHandle, IconButton,
  ColumnSeparator,
  Modal, ModalFooter,
  ColourRampModal,
  DropdownInput, type DropdownGroup,
  ColumnHeader,
  TabNav, type Tab,
  TokenPreviewPanel,
  EditableField, VarCanvasNode,
  CollectionNode,
  CompositeNode,
  ConverterNode,
  NewTokenButton, ColumnLabelNode,
  Button, BezierConnectorEdge, Tooltip, HelpTip,
} from './components';
import { Palette, Type, MoveVertical, Eye, EyeOff, Star, Settings } from 'lucide-react';
import { noop, PREVIEW_TOKEN, ALL_MOCK_TOKENS, BTN_TOKEN, MOCK_BTN_COLLECTION } from './mocks/tokenFixtures';

// ── Node / edge type registries ────────────────────────────────────────────
// Same registries the live canvas uses (App.tsx) — the whole point of this
// page is to prove the specimen IS the production component, not a mock of it.

const NODE_TYPES = {
  token:      VarCanvasNode,
  collection: CollectionNode,
  colLabel:   ColumnLabelNode,
  composite:  CompositeNode,
  converterNode: ConverterNode,
} as const;

const EDGE_TYPES = {
  bezierConnector: BezierConnectorEdge,
} as const;

// ── Canvas specimen nodes ──────────────────────────────────────────────────

const CANVAS_NODES: Node[] = [
  // ── Col A: Primitive tokens ────────────────────────────
  {
    id: 'prim-color', type: 'token', position: { x: 0, y: 0 },
    data: {
      name: '--color-blue-500', rawValue: '#1683ff',
      refs: [], file: 'primitives.css', level: 0, type: 'color',
      sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
    },
  },
  {
    id: 'prim-text', type: 'token', position: { x: 0, y: 88 },
    data: {
      name: '--font-size-body', rawValue: '14px',
      refs: [], file: 'primitives.css', level: 0, type: 'text',
      isDirty: false, onFieldChange: noop,
    },
  },
  {
    id: 'prim-spacing', type: 'token', position: { x: 0, y: 176 },
    data: {
      name: '--spacing-16', rawValue: '16px',
      refs: [], file: 'primitives.css', level: 0, type: 'spacing',
      isDirty: false, onFieldChange: noop,
    },
  },
  // ── Col B: Semantic tokens ─────────────────────────────
  {
    id: 'sem-selected', type: 'token', position: { x: 320, y: 0 },
    selected: true,
    data: {
      name: '--brand-primary', rawValue: 'var(--color-blue-500)',
      refs: ['--color-blue-500'], file: 'semantic.css', level: 1, type: 'color',
      sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
    },
  },
  {
    id: 'sem-dirty', type: 'token', position: { x: 320, y: 88 },
    data: {
      name: '--text-action', rawValue: 'var(--brand-primary)',
      refs: ['--brand-primary'], file: 'semantic.css', level: 1, type: 'color',
      sampleColor: '#1683ff', isDirty: true, onFieldChange: noop,
    },
  },
  {
    id: 'comp-ref', type: 'token', position: { x: 320, y: 176 },
    data: {
      name: '--btn-background', rawValue: 'var(--brand-primary)',
      refs: ['--brand-primary'], file: 'components.css', level: 2, type: 'color',
      sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
    },
  },
  // ── Col C: Collections ─────────────────────────────────
  {
    id: 'coll-collapsed', type: 'collection', position: { x: 640, y: 0 },
    data: {
      id: '--color-blue', prefix: '--color-blue', label: 'color-blue',
      tokens: [
        { name: '--color-blue-100', rawValue: '#dce8ff', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-blue-300', rawValue: '#73b5ff', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-blue-500', rawValue: '#1683ff', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-blue-700', rawValue: '#004db3', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-blue-900', rawValue: '#001f5c', refs: [], file: 'primitives.css', level: 0, type: 'color' },
      ],
      type: 'color', level: 0, file: 'primitives.css',
      expanded: false,
      resolvedColors: ['#dce8ff', '#73b5ff', '#1683ff', '#004db3', '#001f5c'],
      onToggle: noop,
    },
  },
  {
    id: 'coll-expanded', type: 'collection', position: { x: 640, y: 90 },
    data: {
      id: '--color-green', prefix: '--color-green', label: 'color-green',
      tokens: [
        { name: '--color-green-300', rawValue: '#5af0ae', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-green-500', rawValue: '#0ac574', refs: [], file: 'primitives.css', level: 0, type: 'color' },
        { name: '--color-green-700', rawValue: '#067a47', refs: [], file: 'primitives.css', level: 0, type: 'color' },
      ],
      type: 'color', level: 0, file: 'primitives.css',
      expanded: true,
      resolvedColors: ['#5af0ae', '#0ac574', '#067a47'],
      onToggle: noop,
    },
  },
  // ── Col D: Column label ─────────────────────────────────
  // NewTokenButton is NOT shown here — it's a plain presentational component,
  // not a React Flow node, and this canvas's fitView/zoom would influence its
  // rendered size. It gets its own isolated specimen below instead.
  {
    id: 'col-label', type: 'colLabel', position: { x: 960, y: -52 },
    data: { label: 'Primitives', level: 0, sortMode: 'explicit', onSortModeChange: noop },
  },
  // ── Col G — VAR-168 / VAR-166: one card per (set, scope), and the
  //    converter that maps the light ramp onto its reversed dark twin.
  {
    id: 'set-source', type: 'collection', position: { x: 1700, y: 0 },
    data: {
      id: '--global-blue', prefix: '--global-blue', label: 'global-blue-*',
      tokens: [
        { name: '--global-blue-050', rawValue: '#cfe4ff', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-100', rawValue: '#9fc9ff', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-200', rawValue: '#6fadff', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-300', rawValue: '#3f92ff', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-400', rawValue: '#1683ff', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-500', rawValue: '#0d68d1', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-600', rawValue: '#0a4f9e', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-700', rawValue: '#07376b', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-800', rawValue: '#052b52', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-900', rawValue: '#03203f', refs: [], file: 'tokens.css', level: 0, type: 'color' },
        { name: '--global-blue-950', rawValue: '#011021', refs: [], file: 'tokens.css', level: 0, type: 'color' },
      ],
      type: 'color', level: 0, file: 'tokens.css',
      expanded: true, cardWidth: 260,
      resolvedColors: ['#cfe4ff', '#9fc9ff', '#6fadff', '#3f92ff', '#1683ff', '#0d68d1', '#0a4f9e', '#07376b', '#052b52', '#03203f', '#011021'],
      scopeLabel: "light",
      onToggle: noop,
    },
  },
  {
    id: 'set-light', type: 'collection', position: { x: 2300, y: 0 },
    data: {
      id: '--global-brand-blue-light', prefix: '--global-brand-blue-light', label: 'global-brand-blue-light*',
      tokens: [
        { name: '--global-brand-blue-light-050', rawValue: '#cfe4ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-100', rawValue: '#9fc9ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-200', rawValue: '#6fadff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-300', rawValue: '#3f92ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-400', rawValue: '#1683ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-500', rawValue: '#0d68d1', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-600', rawValue: '#0a4f9e', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-700', rawValue: '#07376b', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-800', rawValue: '#052b52', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-900', rawValue: '#03203f', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-light-950', rawValue: '#011021', refs: [], file: 'tokens.css', level: 1, type: 'color' },
      ],
      type: 'color', level: 1, file: 'tokens.css',
      expanded: true, cardWidth: 260,
      resolvedColors: ['#cfe4ff', '#9fc9ff', '#6fadff', '#3f92ff', '#1683ff', '#0d68d1', '#0a4f9e', '#07376b', '#052b52', '#03203f', '#011021'],
      scopeLabel: "root",
      sourceLabel: 'global-blue-*',
      onToggle: noop,
    },
  },
  {
    id: 'set-dark', type: 'collection', position: { x: 2300, y: 460 },
    data: {
      id: '--global-brand-blue-dark', prefix: '--global-brand-blue-dark', label: 'global-brand-blue-dark*',
      tokens: [
        { name: '--global-brand-blue-dark-050', rawValue: '#011021', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-100', rawValue: '#03203f', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-200', rawValue: '#052b52', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-300', rawValue: '#07376b', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-400', rawValue: '#0a4f9e', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-500', rawValue: '#0d68d1', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-600', rawValue: '#1683ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-700', rawValue: '#3f92ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-800', rawValue: '#6fadff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-900', rawValue: '#9fc9ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
        { name: '--global-brand-blue-dark-950', rawValue: '#cfe4ff', refs: [], file: 'tokens.css', level: 1, type: 'color' },
      ],
      type: 'color', level: 1, file: 'tokens.css',
      expanded: true, cardWidth: 260,
      resolvedColors: ['#011021', '#03203f', '#052b52', '#07376b', '#0a4f9e', '#0d68d1', '#1683ff', '#3f92ff', '#6fadff', '#9fc9ff', '#cfe4ff'],
      scopeLabel: "[data-theme='dark']",
      sourceLabel: 'global-blue-* (reversed)',
      onToggle: noop,
    },
  },
  {
    id: 'set-reversal', type: 'converterNode', position: { x: 2030, y: 0 },
    data: { label: 'Set Reversal', detail: 'global-blue-*' },
  },
  // ── Col F — Converter: the transform between a light set and its dark twin ──
  {
    id: 'converter-reversal', type: 'converterNode', position: { x: 1260, y: 420 },
    data: { label: 'Set Reversal', detail: 'global-blue-*' },
  },
  // ── Col E — Composite: a shadow whose parameters are separately bindable ──────
  {
    id: 'composite-shadow', type: 'composite', position: { x: 1260, y: 0 },
    data: {
      name: '--card-shadow-fx',
      dtcgType: 'shadow',
      cardWidth: 300,
      parts: [
        { role: 'offsetX', label: 'x-offset',      value: '0px' },
        { role: 'offsetY', label: 'y-offset',      value: '5px' },
        { role: 'blur',    label: 'blur-radius',   ref: '--shadow-blur-md' },
        { role: 'spread',  label: 'spread-radius', value: '0px' },
        { role: 'color',   label: 'shadow-color',  value: '#00000088' },
      ],
      onToggleExpand: noop,
    },
  },
  {
    id: 'composite-collapsed', type: 'composite', position: { x: 1260, y: 300 },
    data: {
      name: '--btn-border', dtcgType: 'border', expanded: false, cardWidth: 240,
      parts: [
        { role: 'width', label: 'width', value: '1px' },
        { role: 'style', label: 'style', value: 'solid' },
        { role: 'color', label: 'color', ref: '--outline-default' },
      ],
      onToggleExpand: noop,
    },
  },
];

const CANVAS_EDGES: Edge[] = [
  {
    id: 'e1', source: 'prim-color', target: 'sem-selected',
    type: 'bezierConnector', animated: false,
    data: { onDelete: noop },
  },
  {
    id: 'e2', source: 'sem-selected', target: 'sem-dirty',
    type: 'bezierConnector', animated: false, selected: true,
    data: { onDelete: noop },
  },
  {
    id: 'e3', source: 'sem-dirty', target: 'comp-ref',
    type: 'bezierConnector', animated: false,
    data: { onDelete: noop },
  },

  // ── Col G — how a reversed dark set is actually wired ──────────────────
  // The light set feeds its brand counterpart DIRECTLY; only the dark set is
  // routed through Set Reversal. (The Figma mockup draws both outputs leaving
  // the converter, which reads as though the light set were converted too.)
  //
  // Set-to-set relationships use the cards' own set-level connectors, not a
  // member's — the converter reads and writes whole ramps.
  {
    id: 'g1', source: 'set-source', target: 'set-light',
    sourceHandle: 'source', targetHandle: 'target',
    type: 'bezierConnector', animated: false,
    data: { onDelete: noop },
  },
  {
    id: 'g2', source: 'set-source', target: 'set-reversal',
    sourceHandle: 'source', targetHandle: 'target',
    type: 'bezierConnector', animated: false,
    data: { onDelete: noop },
  },
  {
    id: 'g3', source: 'set-reversal', target: 'set-dark',
    sourceHandle: 'source', targetHandle: 'target',
    type: 'bezierConnector', animated: false,
    data: { onDelete: noop },
  },
];

// ── Design token catalogs ──────────────────────────────────────────────────

const SEED_COLORS = [
  { name: '--seed-primary',   light: '#1683ff', dark: '#73b5ff' },
  { name: '--seed-secondary', light: '#0ac574', dark: '#0ac574' },
  { name: '--seed-danger',    light: '#d90a0a', dark: '#d90a0a' },
  { name: '--seed-neutral',   light: '#7d7d7d', dark: '#7d7d7d' },
];

const SURFACE_COLORS = [
  { name: '--surface-app',         light: '#f3f4fa', dark: '#14171a' },
  { name: '--surface-workspace',   light: '#ffffff',  dark: '#000000' },
  { name: '--surface-card',        light: '#f6f6f7', dark: '#292e34' },
  { name: '--surface-row-header',  light: '#e8eaf0', dark: '#1e252c' },
  { name: '--surface-node-active', light: '#dce8ff', dark: '#1a2d4a' },
  { name: '--surface-sidebar',     light: '#f3f4fa', dark: '#14171a' },
];

const TEXT_COLORS = [
  { name: '--text-primary',   light: '#111827', dark: '#e2e8f0' },
  { name: '--text-secondary', light: '#6b7280', dark: '#94a3b8' },
  { name: '--text-label',     light: '#9ca3af', dark: '#64748b' },
  { name: '--text-group',     light: '#4b5563', dark: '#94a3b8' },
];

const BORDER_COLORS = [
  { name: '--outline-default',          light: '#a2a8b2', dark: '#3b424d' },
  { name: '--border-sample',    light: '#7d7d7d80', dark: '#ffffff26' },
  { name: '--node-card-border', light: '#a2a8b2', dark: '#3b424d' },
];

const NODE_COLORS = [
  { name: '--handle-source-bg', light: '#004db3', dark: '#73b5ff' },
  { name: '--handle-target-bg', light: '#004db3', dark: '#73b5ff' },
  { name: '--edge-stroke-default',  light: '#caced5', dark: '#3b424d' },
  { name: '--edge-stroke-selected', light: '#004db3', dark: '#73b5ff' },
  { name: '--node-name-selected',   light: '#1683ff', dark: '#73b5ff' },
];

const FIB_STEPS = [1, 2, 3, 5, 8, 13, 21, 34, 55];
const P2_STEPS  = [1, 2, 4, 8, 16, 32, 64];

const DROPDOWN_GROUPS: DropdownGroup[] = [
  {
    header: 'Sort by',
    options: [
      { value: 'category', label: 'Category' },
      { value: 'explicit', label: 'Explicit' },
      { value: 'alpha',    label: 'Alphanumeric' },
    ],
  },
];

// ── Layout helpers ─────────────────────────────────────────────────────────

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 56 }}>
      <div style={{
        display:      'flex',
        alignItems:   'center',
        gap:          12,
        marginBottom: 20,
        userSelect:   'none',
      }}>
        <span style={{
          fontFamily:    "'JetBrains Mono', monospace",
          fontSize:      9,
          fontWeight:    500,
          color:         'var(--text-label)',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          minWidth:      24,
        }}>
          {n}
        </span>
        <span style={{
          fontFamily:    "'JetBrains Mono', monospace",
          fontSize:      11,
          fontWeight:    500,
          color:         'var(--text-secondary)',
          letterSpacing: '0.10em',
          textTransform: 'uppercase',
        }}>
          {title}
        </span>
        <div style={{ flex: 1, height: 1, background: 'var(--outline-default)', opacity: 0.5 }} />
      </div>
      {children}
    </section>
  );
}

function Grid({ cols = 2, gap = 12, children }: { cols?: number; gap?: number; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap }}>
      {children}
    </div>
  );
}

function Specimen({
  label, state, children, bg, pad = 16, centerX = false, centerY = false, minH, style,
}: {
  label:    string;
  state?:   string;
  children: React.ReactNode;
  bg?:      string;
  pad?:     number;
  centerX?: boolean;
  centerY?: boolean;
  minH?:    number;
  style?:   React.CSSProperties;
}) {
  return (
    <div style={style}>
      <div style={{
        background:  bg ?? 'var(--surface-workspace)',
        border:      '1px solid var(--outline-default)',
        borderRadius: 4,
        padding:     pad,
        minHeight:   minH,
        display:     'flex',
        alignItems:  centerY ? 'center' : 'flex-start',
        justifyContent: centerX ? 'center' : 'flex-start',
        overflow:    'hidden',
      }}>
        {children}
      </div>
      <div style={{
        display:    'flex',
        alignItems: 'baseline',
        gap:        6,
        marginTop:  5,
      }}>
        <span style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize:   10,
          color:      'var(--text-secondary)',
        }}>
          {label}
        </span>
        {state && (
          <span style={{
            fontFamily:    "'JetBrains Mono', monospace",
            fontSize:      9,
            color:         'var(--text-label)',
            letterSpacing: '0.06em',
          }}>
            · {state}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Color swatch ───────────────────────────────────────────────────────────

function ColorRow({ name, light, dark, theme }: { name: string; light: string; dark: string; theme: 'light' | 'dark' }) {
  const hex = theme === 'dark' ? dark : light;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--outline-default)' }}>
      <div style={{
        width: 28, height: 28, borderRadius: 4, flexShrink: 0,
        background: hex,
        border: '1px solid var(--outline-default)',
        boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.06)',
      }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-primary)', lineHeight: 1.4 }}>
          {name}
        </div>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-label)', lineHeight: 1.4 }}>
          {hex}
        </div>
      </div>
    </div>
  );
}

// ── Spacing bar ────────────────────────────────────────────────────────────

function SpacingBar({ name, value }: { name: string; value: number }) {
  const MAX = 64;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '3px 0' }}>
      <div style={{
        width:        Math.min(value, MAX),
        height:       10,
        background:   'var(--seed-primary)',
        borderRadius: 2,
        opacity:      0.7,
        flexShrink:   0,
        transition:   'width 0.2s',
      }} />
      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
        {name} · {value}px
      </span>
    </div>
  );
}

// ── Edge SVG specimens ─────────────────────────────────────────────────────

function EdgeSVG({ selected, showDelete }: { selected?: boolean; showDelete?: boolean }) {
  const stroke      = selected ? 'var(--edge-stroke-selected)'      : 'var(--edge-stroke-default)';
  const strokeWidth = selected ? 3 : 2;
  const dash        = selected ? undefined : 'var(--edge-stroke-dasharray-default)';

  return (
    <svg width={220} height={40} style={{ overflow: 'visible' }}>
      <path
        d="M 0 20 C 70 20, 150 20, 220 20"
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
      <circle cx={0}   cy={20} r={4} fill="var(--handle-source-bg)" stroke="white" strokeWidth={1.5} />
      <circle cx={220} cy={20} r={4} fill="var(--handle-target-bg)" stroke="white" strokeWidth={1}   />
      {showDelete && (
        <foreignObject x={95} y={8} width={30} height={24}>
          <div
            style={{
              width: 18, height: 18, borderRadius: '50%', margin: 'auto',
              border: '1.5px solid var(--seed-danger)',
              background: 'var(--seed-danger)',
              color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 8, cursor: 'pointer',
            }}
          >
            ✕
          </div>
        </foreignObject>
      )}
    </svg>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export function KitchenSink() {
  const [theme, setTheme]                   = useState<'light' | 'dark'>('light');
  const [searchQuery, setSearchQuery]       = useState('');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [modalOpen, setModalOpen]           = useState(false);
  const [modalDarkOpen, setModalDarkOpen]   = useState(false);
  const [rampOpen, setRampOpen]             = useState(false);
  const [dropdownOpen, setDropdownOpen]     = useState(false);
  const [dropdownValue, setDropdownValue]   = useState('category');
  const [editValue, setEditValue]           = useState('var(--color-blue-500)');
  const [sortMode, setSortMode]             = useState<'category' | 'explicit' | 'alpha'>('explicit');
  const [colTargetPath, setColTargetPath]   = useState('/design-system/tokens/semantic');
  const [tabActive, setTabActive]           = useState<Tab>('Primitives');
  const [iconActive, setIconActive]         = useState(false);
  const [toolbarGhosts, setToolbarGhosts]   = useState(false);
  const [toolbarIsolate, setToolbarIsolate] = useState(true);
  const dropdownAnchorRef                   = useRef<HTMLButtonElement>(null);

  return (
    <div
      data-theme={theme}
      style={{
        minHeight:   '100vh',
        background:  'var(--surface-app)',
        color:       'var(--text-primary)',
        fontFamily:  'Inter, sans-serif',
      }}
    >
      {/* ── Sticky chrome bar ───────────────────────────────────────── */}
      <div style={{
        position:            'sticky',
        top:                 0,
        zIndex:              200,
        background:          'var(--node-card-bg)',
        backdropFilter:      'blur(8px)',
        WebkitBackdropFilter:'blur(8px)',
        borderBottom:        '1px solid var(--outline-default)',
        display:             'flex',
        alignItems:          'center',
        justifyContent:      'space-between',
        padding:             '0 24px',
        height:              44,
        userSelect:          'none',
        gap:                 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{
            fontFamily:    "'JetBrains Mono', monospace",
            fontSize:      10,
            fontWeight:    500,
            color:         'var(--seed-primary)',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
          }}>
            Kitchen Sink
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-label)' }}>
            var(anvas — canonical UI inventory
          </span>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          {(['light', 'dark'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              style={{
                height:     26,
                padding:    '0 10px',
                borderRadius: 4,
                border:     `1px solid ${theme === t ? 'var(--seed-primary)' : 'var(--outline-default)'}`,
                background: theme === t ? 'var(--sidebar-active-bg)' : 'transparent',
                color:      theme === t ? 'var(--seed-primary)' : 'var(--text-secondary)',
                fontFamily: 'Inter, sans-serif',
                fontSize:   11,
                fontWeight: 500,
                cursor:     'pointer',
                transition: 'all 0.12s',
              }}
            >
              {t === 'light' ? '☀' : '◐'} {t}
            </button>
          ))}
        </div>
      </div>

      {/* ── Page body ───────────────────────────────────────────────── */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '36px 24px 80px' }}>

        {/* ════════════════════════════════════════════════════════════
            01  DESIGN TOKENS
        ════════════════════════════════════════════════════════════ */}
        <Section n="01" title="Design Tokens">

          <Grid cols={4} gap={24}>
            {/* Seed colors */}
            <Specimen label="Seed colors" pad={12}>
              <div style={{ width: '100%' }}>
                {SEED_COLORS.map(c => (
                  <ColorRow key={c.name} {...c} theme={theme} />
                ))}
              </div>
            </Specimen>

            {/* Surface colors */}
            <Specimen label="Surfaces" pad={12}>
              <div style={{ width: '100%' }}>
                {SURFACE_COLORS.map(c => (
                  <ColorRow key={c.name} {...c} theme={theme} />
                ))}
              </div>
            </Specimen>

            {/* Text + border colors */}
            <Specimen label="Text + borders" pad={12}>
              <div style={{ width: '100%' }}>
                {TEXT_COLORS.map(c => (
                  <ColorRow key={c.name} {...c} theme={theme} />
                ))}
                <div style={{ marginTop: 8 }}>
                  {BORDER_COLORS.map(c => (
                    <ColorRow key={c.name} {...c} theme={theme} />
                  ))}
                </div>
              </div>
            </Specimen>

            {/* Node + edge colors */}
            <Specimen label="Nodes + edges" pad={12}>
              <div style={{ width: '100%' }}>
                {NODE_COLORS.map(c => (
                  <ColorRow key={c.name} {...c} theme={theme} />
                ))}
              </div>
            </Specimen>
          </Grid>

          {/* Spacing scales */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 16 }}>
            <Specimen label="Fibonacci spacing scale (--spacing-*)" pad={14}>
              <div style={{ width: '100%' }}>
                {FIB_STEPS.map(v => (
                  <SpacingBar key={v} name={`--spacing-${v}`} value={v} />
                ))}
              </div>
            </Specimen>
            <Specimen label="Power-of-2 spacing scale (--space2-*)" pad={14}>
              <div style={{ width: '100%' }}>
                {P2_STEPS.map(v => (
                  <SpacingBar key={v} name={`--space2-${v}`} value={v} />
                ))}
              </div>
            </Specimen>
          </div>

          {/* Typography */}
          <Specimen label="Typography — Inter (UI) + JetBrains Mono (code/values)" pad={20} minH={120} style={{ marginTop: 16 }}>
            <div style={{ display: 'flex', gap: 48, flexWrap: 'wrap', width: '100%' }}>
              <div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.065em', textTransform: 'uppercase', marginBottom: 4 }}>
                  VARCANVAS
                </div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>Inter 600 — Header text</div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', marginBottom: 2 }}>Inter 500 — UI labels</div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 13, fontWeight: 400, color: 'var(--text-secondary)', marginBottom: 2 }}>Inter 400 — Body text</div>
                <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 11, fontWeight: 400, color: 'var(--text-label)', marginBottom: 2 }}>Inter 400 11px — Captions</div>
              </div>
              <div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 14, fontWeight: 500, color: 'var(--text-primary)', marginBottom: 4 }}>--color-blue-500</div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 500, color: 'var(--text-primary)', marginBottom: 2 }}>Mono 500 — Token names</div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, fontWeight: 400, color: 'var(--text-secondary)', marginBottom: 2 }}>Mono 400 — Token values</div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 500, color: 'var(--text-label)', marginBottom: 2 }}>Mono 500 10px — Pills / metadata</div>
              </div>
            </div>
          </Specimen>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            02  APP CHROME
        ════════════════════════════════════════════════════════════ */}
        <Section n="02" title="App Chrome">

          {/* Header */}
          <Specimen label="Header" pad={0}>
            <div style={{ width: '100%' }}>
              <Header
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                themeMode={theme}
                onThemeModeChange={m => setTheme(m === 'system' ? 'light' : m)}
              />
            </div>
          </Specimen>

          {/* StatusBar variants */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
            <Specimen label="StatusBar" state="connected · 3 files" pad={0}>
              <div style={{ width: '100%' }}>
                <StatusBar
                  connected
                  totalTokens={142}
                  byLevel={[88, 38, 16]}
                  fileCount={3}
                  activeFilesLabel="semantic.css"
                />
              </div>
            </Specimen>
            <Specimen label="StatusBar" state="disconnected" pad={0}>
              <div style={{ width: '100%' }}>
                <StatusBar
                  connected={false}
                  totalTokens={0}
                  byLevel={[0, 0, 0]}
                  fileCount={0}
                />
              </div>
            </Specimen>
          </div>

          {/* BottomBar variants */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginTop: 12 }}>
            <Specimen label="BottomBar" state="idle (undo/redo disabled)" pad={0}>
              <div style={{ width: '100%' }}>
                <BottomBar canUndo={false} canRedo={false} />
              </div>
            </Specimen>
            <Specimen label="BottomBar" state="can undo" pad={0}>
              <div style={{ width: '100%' }}>
                <BottomBar canUndo canRedo={false} />
              </div>
            </Specimen>
            <Specimen label="BottomBar" state="can undo + redo" pad={0}>
              <div style={{ width: '100%' }}>
                <BottomBar canUndo canRedo />
              </div>
            </Specimen>
          </div>

          {/* FloatingToolbar — floats over the graph in the app, so each specimen is a
              positioned box standing in for the canvas. Drag the grip to move it: it
              stays 16px inside the box. Toggle a button to see Default ↔ Pressed. The
              layout switch is disabled until free-form layout exists. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginTop: 12 }}>
            <Specimen label="FloatingToolbar" state="all off (Default)" pad={0} bg="var(--surface-app)">
              <div style={{ position: 'relative', width: '100%', height: 132 }}>
                <FloatingToolbar id="ta-sink-toolbar-off" />
              </div>
            </Specimen>
            <Specimen label="FloatingToolbar" state="Highlight Token Chain on (Pressed)" pad={0} bg="var(--surface-app)">
              <div style={{ position: 'relative', width: '100%', height: 132 }}>
                <FloatingToolbar id="ta-sink-toolbar-isolate" highlightDeps />
              </div>
            </Specimen>
            <Specimen label="FloatingToolbar" state="interactive (click to toggle, drag the grip)" pad={0} bg="var(--surface-app)">
              <div style={{ position: 'relative', width: '100%', height: 132 }}>
                <FloatingToolbar
                  id="ta-sink-toolbar-live"
                  highlightDeps={toolbarIsolate}
                  onHighlightDepsChange={on => { setToolbarIsolate(on); if (!on) { setToolbarGhosts(false); } }}
                  hideGhosts={toolbarGhosts}
                  onHideGhostsChange={setToolbarGhosts}
                />
              </div>
            </Specimen>
          </div>

          <div style={{ marginTop: 12 }}>
            <Specimen label="LayoutSwitch" state="column · free-form · disabled" pad={16} centerY minH={64}>
              <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
                <LayoutSwitch value="column" />
                <LayoutSwitch value="free" />
                <LayoutSwitch value="column" disabled />
                <LayoutSwitch value="free" disabled />
              </div>
            </Specimen>
          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            03  SIDEBAR & NAVIGATION
        ════════════════════════════════════════════════════════════ */}
        <Section n="03" title="Sidebar & Navigation">
          <Grid cols={4} gap={12}>

            {/* Sidebar — stacked mode (narrow) */}
            <Specimen label="Sidebar" state="stacked (w=122)" pad={0} minH={240}>
              <div style={{ width: '100%', height: 300, display: 'flex' }}>
                <Sidebar
                  width={122}
                  activeCategories={new Set(['color'])}
                  files={['tokens/primitives.css', 'tokens/semantic.css', 'tokens/components.css']}
                  activeFiles={new Set(['tokens/semantic.css'])}
                />
              </div>
            </Specimen>

            {/* Sidebar — inline mode (wider) */}
            <Specimen label="Sidebar" state="inline (w=160)" pad={0} minH={240}>
              <div style={{ width: '100%', height: 300, display: 'flex' }}>
                <Sidebar
                  width={160}
                  activeCategories={new Set(['numerical', 'font'])}
                  files={['tokens/primitives.css', 'tokens/semantic.css']}
                />
              </div>
            </Specimen>

            {/* SidebarBtn — stacked */}
            <Specimen label="SidebarBtn" state="layout=stacked" pad={8} minH={200}>
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <SidebarBtn label="Color"   icon={<Palette      size={16} strokeWidth={1.5} />} layout="stacked" />
                <SidebarBtn label="Text"    icon={<Type         size={16} strokeWidth={1.5} />} layout="stacked" active />
                <SidebarBtn label="Spacing" icon={<MoveVertical size={16} strokeWidth={1.5} />} layout="stacked" />
              </div>
            </Specimen>

            {/* SidebarBtn — inline */}
            <Specimen label="SidebarBtn" state="layout=inline" pad={8} minH={200}>
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <SidebarBtn label="Color"   icon={<Palette      size={16} strokeWidth={1.5} />} layout="inline" />
                <SidebarBtn label="Text"    icon={<Type         size={16} strokeWidth={1.5} />} layout="inline" active />
                <SidebarBtn label="Spacing" icon={<MoveVertical size={16} strokeWidth={1.5} />} layout="inline" />
              </div>
            </Specimen>

            {/* ColumnSeparator (VAR-162) */}
            <Specimen label="ColumnSeparator" state="full-height rule · grip · add-column" pad={0} minH={240} centerX>
              <div style={{ position: 'relative', height: 220, width: 120, display: 'flex', justifyContent: 'center' }}>
                <ColumnSeparator onResize={noop} onAddColumn={noop} addLabel="Add a column" />
              </div>
            </Specimen>

            {/* GripHandle */}
            <Specimen label="GripHandle" state="rest → hover (try dragging)" pad={0} minH={240} centerX>
              <div style={{ display: 'flex', height: 240, width: 48, alignItems: 'stretch', justifyContent: 'center' }}>
                <div style={{ width: 8, background: 'var(--surface-sidebar)', border: '1px solid var(--outline-default)' }} />
                <GripHandle onResize={noop} />
                <div style={{ width: 8, background: 'var(--surface-sidebar)', border: '1px solid var(--outline-default)' }} />
              </div>
            </Specimen>
          </Grid>
          {/* TabNav + IconButton row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>

            <Specimen label="TabNav" state="Primitives / Semantic / Components" pad={0} minH={44}>
              <div style={{ width: '100%', height: 44, borderBottom: '1px solid var(--outline-default)', display: 'flex', alignItems: 'stretch' }}>
                <TabNav active={tabActive} onChange={setTabActive} />
              </div>
            </Specimen>

            <Specimen label="IconButton" state="inactive / active / toggle" pad={16} centerY minH={44}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <IconButton ariaLabel="View"     icon={<Eye     size={14} strokeWidth={1.75} />} />
                <IconButton ariaLabel="Hide"     icon={<EyeOff  size={14} strokeWidth={1.75} />} active />
                <IconButton ariaLabel="Favourite" icon={<Star   size={14} strokeWidth={1.75} />} active={iconActive} onClick={() => setIconActive(v => !v)} />
                <IconButton ariaLabel="Preferences" icon={<Settings size={14} strokeWidth={1.5} />} />
              </div>
            </Specimen>

            <Specimen label="HelpTip" state="top / right / bottom / left" pad={16} centerY minH={44}>
              <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
                <HelpTip placement="top"    content="Opens above the icon." label="Top" />
                <HelpTip placement="right"  content="Opens to the right of the icon." label="Right" />
                <HelpTip placement="bottom" content="Opens below the icon." label="Bottom" />
                <HelpTip placement="left"   content="Opens to the left of the icon." label="Left" />
              </div>
            </Specimen>

            <Specimen label="Tooltip" state="on any element, with or without an arrow" pad={16} centerY minH={44}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Tooltip content="Wraps any element." placement="bottom"><Button variant="secondary">Hover me</Button></Tooltip>
                <Tooltip content="Without the arrow." placement="bottom" arrow={false}><Button variant="secondary">No arrow</Button></Tooltip>
              </div>
            </Specimen>

          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            04  COLUMN HEADER & DROPDOWN
        ════════════════════════════════════════════════════════════ */}
        <Section n="04" title="Column Header & Dropdown">
          <Grid cols={3} gap={12}>

            <Specimen label="ColumnHeader" state="sort=explicit" pad={16}>
              <ColumnHeader
                label="Primitives"
                sortMode="explicit"
                onSortModeChange={noop}
                theme={theme}
              />
            </Specimen>

            <Specimen label="ColumnHeader" state="sort=alpha" pad={16}>
              <ColumnHeader
                label="Semantic"
                sortMode="alpha"
                onSortModeChange={noop}
                theme={theme}
              />
            </Specimen>

            {/* VAR-81: columnTargetPath — folder dropdown under the title, prep for VAR-74 */}
            <Specimen label="ColumnHeader" state="targetPath + More menu" pad={16}>
              <ColumnHeader
                label="Semantic"
                sortMode="explicit"
                onSortModeChange={noop}
                theme={theme}
                targetPath={colTargetPath}
                targetPathOptions={['/design-system/tokens/semantic', '/design-system/tokens/component']}
                onTargetPathChange={setColTargetPath}
                neighbours={{ left: 'Primitives', right: 'Components' }}
                onColumnAction={noop}
              />
            </Specimen>

            <Specimen label="DropdownInput" state="open (portal)" pad={16} minH={120} centerX>
              <div>
                <button
                  ref={dropdownAnchorRef}
                  onClick={() => setDropdownOpen(v => !v)}
                  style={{
                    height: 26, padding: '0 10px', borderRadius: 4,
                    border: `1px solid ${dropdownOpen ? 'var(--seed-primary)' : 'var(--outline-default)'}`,
                    background: 'transparent', color: 'var(--text-secondary)',
                    fontFamily: 'Inter, sans-serif', fontSize: 12, cursor: 'pointer',
                  }}
                >
                  {dropdownValue} ▾
                </button>
                <DropdownInput
                  open={dropdownOpen}
                  anchorEl={dropdownAnchorRef.current}
                  value={dropdownValue}
                  groups={DROPDOWN_GROUPS}
                  onSelect={setDropdownValue}
                  onClose={() => setDropdownOpen(false)}
                  theme={theme}
                />
              </div>
            </Specimen>
          </Grid>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            05  FLOW CANVAS NODES
        ════════════════════════════════════════════════════════════ */}
        <Section n="05" title="Flow Canvas Nodes">
          <div style={{
            border:       '1px solid var(--outline-default)',
            borderRadius: 4,
            overflow:     'hidden',
            height:       420,
          }}>
            <ReactFlowProvider>
              <ReactFlow
                nodes={CANVAS_NODES}
                edges={CANVAS_EDGES}
                nodeTypes={NODE_TYPES}
                edgeTypes={EDGE_TYPES}
                fitView
                fitViewOptions={{ padding: 0.18 }}
                zoomOnScroll={false}
                zoomOnPinch={false}
                panOnDrag
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                style={{ background: 'var(--surface-app)' }}
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={20}
                  size={1}
                  color="var(--outline-default)"
                />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
          <div style={{
            display:   'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap:       0,
            marginTop: 8,
            border:    '1px solid var(--outline-default)',
            borderRadius: 4,
            overflow: 'hidden',
          }}>
            {[
              ['Col A', 'VarCanvasNode — primitive (color / text / spacing)'],
              ['Col B', 'VarCanvasNode — semantic (selected · dirty · component-level)'],
              ['Col C', 'CollectionNode — collapsed + expanded'],
              ['Col D', 'ColumnLabelNode'],
              ['Col E', 'CompositeNode — shadow (expanded) + border (collapsed)'],
              ['Col F', 'ConverterNode — Set Reversal (VAR-166 / VAR-168)'],
              ['Col G', 'Set reversal — light set feeds root directly; only dark goes through the converter'],
            ].map(([col, desc]) => (
              <div key={col} style={{
                padding:    '6px 10px',
                borderRight: '1px solid var(--outline-default)',
                background:  'var(--surface-row-header)',
              }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, fontWeight: 600, color: 'var(--seed-primary)', letterSpacing: '0.08em', marginBottom: 2 }}>{col}</div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{desc}</div>
              </div>
            ))}
          </div>

          {/* NewTokenButton — isolated. This is a plain presentational component
              (not a React Flow node), rendered directly here with fixed props so
              it is never influenced by canvas zoom/pan or column-resize state —
              the exact same component the live canvas overlay wraps. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
            <Specimen label="NewTokenButton" state="rest → hover (canonical, page-independent)" pad={20} centerX centerY minH={64}>
              <NewTokenButton width={240} onClick={noop} />
            </Specimen>
          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            06  PREVIEW PANEL
        ════════════════════════════════════════════════════════════ */}
        <Section n="06" title="Preview Panel">
          <Grid cols={2} gap={12}>

            <Specimen label="TokenPreviewPanel" state="expanded" pad={0} minH={400}>
              <div style={{ display: 'flex', height: 420, width: '100%', overflow: 'hidden' }}>
                <TokenPreviewPanel
                  token={PREVIEW_TOKEN}
                  allTokens={ALL_MOCK_TOKENS}
                  collapsed={false}
                  expandedWidth={240}
                  onToggleCollapse={noop}
                  onClose={noop}
                />
              </div>
            </Specimen>

            <Specimen label="TokenPreviewPanel" state="collapsed (36px sliver)" pad={0} minH={400}>
              <div style={{ display: 'flex', height: 420, width: '100%', overflow: 'hidden', gap: 1, background: 'var(--surface-app)' }}>
                {/* Simulated canvas area */}
                <div style={{ flex: 1, background: 'var(--surface-app)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-label)' }}>canvas</span>
                </div>
                <TokenPreviewPanel
                  token={PREVIEW_TOKEN}
                  allTokens={ALL_MOCK_TOKENS}
                  collapsed
                  onToggleCollapse={noop}
                  onClose={noop}
                />
              </div>
            </Specimen>

            <Specimen label="TokenPreviewPanel" state="live sample — button-named token" pad={0} minH={400}>
              <div style={{ display: 'flex', height: 420, width: '100%', overflow: 'hidden' }}>
                <TokenPreviewPanel
                  token={BTN_TOKEN}
                  allTokens={ALL_MOCK_TOKENS}
                  collapsed={false}
                  expandedWidth={240}
                  onToggleCollapse={noop}
                  onClose={noop}
                />
              </div>
            </Specimen>

            <Specimen label="TokenPreviewPanel" state="live sample — button-named collection" pad={0} minH={400}>
              <div style={{ display: 'flex', height: 420, width: '100%', overflow: 'hidden' }}>
                <TokenPreviewPanel
                  collection={MOCK_BTN_COLLECTION}
                  allTokens={ALL_MOCK_TOKENS}
                  collapsed={false}
                  expandedWidth={240}
                  onToggleCollapse={noop}
                  onClose={noop}
                />
              </div>
            </Specimen>
          </Grid>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            07  EDITABLE FIELD
        ════════════════════════════════════════════════════════════ */}
        <Section n="07" title="Editable Field">
          <Grid cols={3} gap={12}>

            <Specimen label="EditableField" state="rest (click to edit)" pad={14} centerY minH={60}>
              <div style={{ width: '100%', background: 'var(--surface-workspace)', border: '1px solid var(--outline-default)', borderRadius: 4, padding: '5px 8px' }}>
                <EditableField
                  value="var(--color-blue-500)"
                  fontSize={11}
                  fontWeight={400}
                  color="var(--text-secondary)"
                  onCommit={noop}
                />
              </div>
            </Specimen>

            <Specimen label="EditableField" state="with dirty badge" pad={14} centerY minH={60}>
              <div style={{ width: '100%', background: 'var(--surface-workspace)', border: '1px solid var(--outline-default)', borderRadius: 4, padding: '5px 8px' }}>
                <EditableField
                  value={editValue}
                  fontSize={11}
                  fontWeight={400}
                  color="var(--text-secondary)"
                  showDirtyBadge
                  onCommit={v => setEditValue(v)}
                />
              </div>
            </Specimen>

            <Specimen label="EditableField" state="wrap=true (preview panel style)" pad={14} centerY minH={60}>
              <div style={{ width: '100%', background: 'var(--surface-workspace)', border: '1px solid var(--outline-default)', borderRadius: 4, padding: '5px 8px' }}>
                <EditableField
                  value="var(--spacing-16)"
                  fontSize={12}
                  fontWeight={500}
                  color="var(--text-primary)"
                  wrap
                  onCommit={noop}
                />
              </div>
            </Specimen>

          </Grid>

          {/* Token field input (active editing state shown via CSS in graph.css) */}
          <div style={{ marginTop: 8 }}>
            <Specimen label=".token-field-input" state="editing (blue underline, transparent bg)" pad={14} centerY minH={48}>
              <input
                className="token-field-input"
                defaultValue="var(--color-blue-500)"
                style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-secondary)', width: 240 }}
                readOnly
              />
            </Specimen>
          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            08  BUTTON & MODAL / OVERLAYS
        ════════════════════════════════════════════════════════════ */}
        <Section n="08" title="Button & Modal / Overlays">

          {/* Button — canonical component (Figma node 42:126), not a mock.
              Toggle the page theme above to inspect both light and dark. */}
          <Grid cols={3} gap={12}>
            <Specimen label="Button" state="variant=primary — enabled / disabled" pad={16} centerY minH={56}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Button variant="primary">Create token</Button>
                <Button variant="primary" disabled>Create token</Button>
              </div>
            </Specimen>
            <Specimen label="Button" state="variant=secondary — enabled / disabled" pad={16} centerY minH={56}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Button variant="secondary">Cancel</Button>
                <Button variant="secondary" disabled>Cancel</Button>
              </div>
            </Specimen>
            <Specimen label="Button" state="variant=link — enabled / disabled" pad={16} centerY minH={56}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Button variant="link">Learn more</Button>
                <Button variant="link" disabled>Learn more</Button>
              </div>
            </Specimen>
          </Grid>

          <div style={{ marginTop: 12 }}>
          <Grid cols={2} gap={12}>

            <Specimen label="ColourRampModal" state="Generate Shades Set — TOK-6/28 (click to open)" pad={20} minH={80} centerX centerY>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: '100%' }}>
                <Button variant="primary" onClick={() => setRampOpen(true)}>
                  Open Shade Generator
                </Button>
                <ColourRampModal open={rampOpen} onClose={() => setRampOpen(false)} theme="light" />
              </div>
            </Specimen>

            <Specimen label="Modal" state="light theme (click to open)" pad={20} minH={80} centerX centerY>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: '100%' }}>
                <Button variant="primary" onClick={() => setModalOpen(true)}>
                  Open Modal (light)
                </Button>
                <Modal title="New token" open={modalOpen} onClose={() => setModalOpen(false)} theme="light">
                  <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 14, color: '#3d434b' }}>
                    Token name and value go here. This is the modal body content area.
                  </div>
                </Modal>
                {modalOpen && (
                  <ModalFooter
                    onCancel={() => setModalOpen(false)}
                    onConfirm={() => setModalOpen(false)}
                    confirmLabel="Create token"
                  />
                )}
              </div>
            </Specimen>

            <Specimen label="Modal" state="dark theme (click to open)" pad={20} minH={80} centerX centerY bg="var(--surface-card)">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: '100%' }}>
                <Button variant="primary" onClick={() => setModalDarkOpen(true)}>
                  Open Modal (dark)
                </Button>
                <Modal title="Preferences" open={modalDarkOpen} onClose={() => setModalDarkOpen(false)} theme="dark">
                  <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 14, color: '#f6f6f7' }}>
                    Preferences modal in dark theme. Body content area.
                  </div>
                </Modal>
              </div>
            </Specimen>

          </Grid>
          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            09  EDGES
        ════════════════════════════════════════════════════════════ */}
        <Section n="09" title="Edges">
          <Grid cols={3} gap={12}>

            <Specimen label="BezierConnectorEdge" state="default (dashed, grey)" pad={24} centerX centerY minH={80}>
              <EdgeSVG />
            </Specimen>

            <Specimen label="BezierConnectorEdge" state="selected (solid, blue)" pad={24} centerX centerY minH={80}>
              <EdgeSVG selected />
            </Specimen>

            <Specimen label="BezierConnectorEdge" state="hovered — delete button visible" pad={24} centerX centerY minH={80}>
              <EdgeSVG showDelete />
            </Specimen>

          </Grid>

          {/* Edge token summary */}
          <div style={{
            marginTop:  12,
            padding:    '10px 14px',
            background: 'var(--surface-row-header)',
            borderRadius: 4,
            display:    'flex',
            gap:        32,
            flexWrap:   'wrap',
          }}>
            {[
              ['--edge-stroke-default',         'var(--edge-stroke-default)'],
              ['--edge-stroke-selected',         'var(--edge-stroke-selected)'],
              ['--edge-stroke-width-default',    '2px  (var(--spacing-2))'],
              ['--edge-stroke-width-selected',   '3px  (var(--spacing-3))'],
            ].map(([name, val]) => (
              <div key={name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-label)', letterSpacing: '0.05em' }}>{name}</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-primary)' }}>{val}</span>
              </div>
            ))}
          </div>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            10  HANDLE STYLES
        ════════════════════════════════════════════════════════════ */}
        <Section n="10" title="Handles">
          <Grid cols={2} gap={12}>

            <Specimen label="Source handle" state="8×8, --handle-source-bg, white border 1.5px" pad={24} centerX centerY minH={60}>
              <svg width={16} height={16}>
                <circle
                  cx={8} cy={8} r={4}
                  fill="var(--handle-source-bg)"
                  stroke="white"
                  strokeWidth={1.5}
                />
              </svg>
            </Specimen>

            <Specimen label="Target handle" state="8×8, --handle-target-bg, white border 1px · opacity 0.5 → 1 on node selection" pad={24} centerX centerY minH={60}>
              <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <svg width={16} height={16}>
                    <circle cx={8} cy={8} r={4} fill="var(--handle-target-bg)" stroke="white" strokeWidth={1} opacity={0.5} />
                  </svg>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 8, color: 'var(--text-label)' }}>rest</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <svg width={16} height={16}>
                    <circle cx={8} cy={8} r={4} fill="var(--handle-target-bg)" stroke="white" strokeWidth={1} opacity={1} />
                  </svg>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 8, color: 'var(--text-label)' }}>selected</span>
                </div>
              </div>
            </Specimen>

          </Grid>
        </Section>

        {/* ════════════════════════════════════════════════════════════
            11  COLOR SHADE GENERATOR  (TOK-4 · sprint active)
        ════════════════════════════════════════════════════════════ */}
        <Section n="11" title="Color Shade Generator">
          <Grid cols={3} gap={12}>

            <Specimen label="ColorShadeGen" state="Method 1 — OKLCH ramp (active sprint)" pad={0} minH={120} centerX centerY>
              <div style={{
                display:      'flex',
                flexDirection:'column',
                alignItems:   'center',
                gap:          8,
                padding:      24,
              }}>
                <div style={{
                  width:        48,
                  height:       48,
                  borderRadius: '50%',
                  background:   'linear-gradient(135deg, oklch(97% 0.02 290), oklch(19% 0.085 290))',
                  border:       '1px solid var(--outline-default)',
                }} />
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-label)', textAlign: 'center' }}>
                  Component pending — see TOK-4
                </span>
              </div>
            </Specimen>

            <Specimen label="ColorShadeGen" state="Method 2 — Contrast-based (backlog)" pad={16} minH={120} centerX centerY>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-label)', opacity: 0.5 }}>
                Soon
              </span>
            </Specimen>

            <Specimen label="ColorShadeGen" state="Method 3 — Bezier curve editor (backlog)" pad={16} minH={120} centerX centerY>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-label)', opacity: 0.5 }}>
                Soon
              </span>
            </Specimen>

          </Grid>
        </Section>

        {/* ── Footer ────────────────────────────────────────────────── */}
        <div style={{
          borderTop:  '1px solid var(--outline-default)',
          paddingTop: 20,
          display:    'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity:    0.5,
        }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-label)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            var(anvas · Kitchen Sink · Dev only
          </span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: 'var(--text-label)' }}>
            {VERSION}
          </span>
        </div>
      </div>
    </div>
  );
}
