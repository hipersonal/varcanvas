import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { CollectionNode, type CollectionNodeData } from './CollectionNode';
import type { TokenEntry } from '../types';

// VAR-168: one card per (set, scope). The card names the scope its values come
// from, so a light ramp and its dark counterpart read as two sets rather than
// one merged into a single strip.

const tokens: TokenEntry[] = ['050', '100', '200'].map(step => ({
  name: `--global-blue-${step}`,
  rawValue: '#1683ff',
  refs: [],
  file: 'tokens.css',
  level: 0,
  type: 'color' as const,
}));

function renderCard(data: Partial<CollectionNodeData> = {}) {
  const nodes = [{
    id: 'set1',
    type: 'collection',
    position: { x: 0, y: 0 },
    data: {
      id: 'set1',
      prefix: '--global-blue',
      label: 'global-blue-*',
      tokens,
      type: 'color',
      level: 0,
      file: 'tokens.css',
      expanded: true,
      resolvedColors: ['#cfe4ff', '#8ec2ff', '#1683ff'],
      onToggle: () => {},
      ...data,
    } as CollectionNodeData,
  }];
  return render(
    <ReactFlowProvider>
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={nodes} edges={[]} nodeTypes={{ collection: CollectionNode }} />
      </div>
    </ReactFlowProvider>,
  );
}

describe('CollectionNode — scope label', () => {
  it('names the scope the card stands for', () => {
    renderCard({ scopeLabel: "[data-theme='dark']" });
    expect(screen.getByText("[data-theme='dark']")).toBeInTheDocument();
  });

  it('no longer offers a light/dark legend — a card is one scheme now', () => {
    // The legend captioned a dark ramp this component invented by reversing
    // the light one. Real dark values live on their own card (VAR-168).
    renderCard({ scopeLabel: 'root' });
    expect(screen.queryByText('light ⁄ dark')).not.toBeInTheDocument();
    renderCard();
    expect(screen.queryByText('light ⁄ dark')).not.toBeInTheDocument();
  });

  it('shows one sample per row, not a sample and a guess', () => {
    const { container } = renderCard({ scopeLabel: 'root' });
    const rows = [...container.querySelectorAll('[title^="#"]')];
    // Three members, three dots — previously six.
    expect(rows).toHaveLength(3);
  });

  it('hides the scope label while collapsed', () => {
    renderCard({ scopeLabel: 'light', expanded: false });
    expect(screen.queryByText('light')).not.toBeInTheDocument();
  });
});

describe('CollectionNode — source label', () => {
  it('shows what a derived set came from, in place of the count', () => {
    renderCard({ sourceLabel: 'global-blue-* (reversed)' });
    expect(screen.getByText('global-blue-* (reversed)')).toBeInTheDocument();
    expect(screen.queryByText('3 tokens')).not.toBeInTheDocument();
  });

  it('falls back to the token count', () => {
    renderCard();
    expect(screen.getByText('3 tokens')).toBeInTheDocument();
  });
});

describe('CollectionNode — set-level connectors', () => {
  const handleIds = (container: HTMLElement) =>
    [...container.querySelectorAll('.react-flow__handle')]
      .map(h => (h as HTMLElement).dataset.handleid);

  it('gives the card its own pair, for relationships that belong to the set', () => {
    const { container } = renderCard();
    const ids = handleIds(container);
    expect(ids).toContain('target');
    expect(ids).toContain('source');
  });

  it('offers the entry point even on a primitive set, where members have none', () => {
    // A set written by a converter can hold nothing but literals (level 0) and
    // still be what the converter writes to.
    const { container } = renderCard({ level: 0 });
    const targets = [...container.querySelectorAll('.react-flow__handle-left')]
      .map(h => (h as HTMLElement).dataset.handleid);
    expect(targets).toEqual(['target']);   // no per-member entry points at level 0
  });

  it('keeps the pair while collapsed, so set edges survive collapsing', () => {
    const { container } = renderCard({ expanded: false });
    const ids = handleIds(container);
    expect(ids).toContain('target');
    expect(ids).toContain('source');
  });

  it('cannot collide with a member handle — member ids are always `--` prefixed', () => {
    const { container } = renderCard({ level: 1 });
    const ids = handleIds(container);
    expect(ids.filter(id => id === 'source')).toHaveLength(1);
    expect(ids.filter(id => id === 'target')).toHaveLength(1);
    expect(ids.filter(id => id?.startsWith('--')).length).toBeGreaterThan(0);
  });
});

describe('CollectionNode — pinned', () => {
  it('shows the pin on a set pinned to the canvas, and not on one that is not', () => {
    const { container, unmount } = renderCard({ isPinned: true });
    expect(container.querySelector('.token-card__pin')).not.toBeNull();
    unmount();
    const other = renderCard();
    expect(other.container.querySelector('.token-card__pin')).toBeNull();
  });
});
