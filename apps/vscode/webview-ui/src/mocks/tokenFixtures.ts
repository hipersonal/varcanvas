// tokenFixtures.ts — shared mock token data for dev/specimen surfaces.
// Single source of truth for KitchenSink.tsx (?sink) and Storybook stories,
// so the two don't drift into divergent mock data over time.

import type { TokenNodeData, CollectionNodeData } from '../components';

export const noop = () => {};

export const PREVIEW_TOKEN: TokenNodeData = {
  name: '--brand-primary',
  rawValue: 'var(--color-blue-500)',
  refs: ['--color-blue-500'],
  file: 'tokens/semantic.css',
  level: 1,
  type: 'color',
  sampleColor: '#1683ff',
  isDirty: true,
  onFieldChange: noop,
};

export const ALL_MOCK_TOKENS: TokenNodeData[] = [
  PREVIEW_TOKEN,
  {
    name: '--color-blue-500', rawValue: '#1683ff', refs: [], file: 'tokens/primitives.css',
    level: 0, type: 'color', sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
  },
  {
    name: '--btn-background', rawValue: 'var(--brand-primary)', refs: ['--brand-primary'],
    file: 'tokens/components.css', level: 2, type: 'color',
    sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
  },
  {
    name: '--icon-color', rawValue: 'var(--brand-primary)', refs: ['--brand-primary'],
    file: 'tokens/components.css', level: 2, type: 'color',
    sampleColor: '#1683ff', isDirty: false, onFieldChange: noop,
  },
];

/** The one entry in ALL_MOCK_TOKENS whose name triggers LiveSample's
 *  'button' kind — used to demo TokenPreviewPanel's live-sample section. */
export const BTN_TOKEN: TokenNodeData = ALL_MOCK_TOKENS[2];

/** A synthetic "button" collection — demos the collection-view live sample,
 *  whose bg/fg/border roles are scanned across real sibling members
 *  (unlike a single token, which has no siblings to scan). */
export const MOCK_BTN_COLLECTION: CollectionNodeData = {
  id: '--btn-primary', prefix: '--btn-primary', label: 'btn-primary',
  tokens: [
    { name: '--btn-primary-bg', rawValue: '#1683ff', refs: [], file: 'tokens/components.css', level: 2, type: 'color' },
    { name: '--btn-primary-text', rawValue: '#ffffff', refs: [], file: 'tokens/components.css', level: 2, type: 'color' },
    { name: '--btn-primary-border', rawValue: '#004db3', refs: [], file: 'tokens/components.css', level: 2, type: 'color' },
  ],
  type: 'color', level: 2, file: 'tokens/components.css',
  expanded: true,
  resolvedColors: ['#1683ff', '#ffffff', '#004db3'],
  onToggle: noop,
};
