import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Position } from '@xyflow/react';
import { ImportChainEdge, arrowPath, loopPath } from './ImportChainEdge';
import { importChainCopy } from '../utils/importChainCopy';

describe('loopPath', () => {
  it('bulges left of both ends, further for groups further apart, within the gutter', () => {
    const near = loopPath(100, 0, 100, 50);
    const far  = loopPath(100, 0, 100, 2000);
    const reach = (d: string) => 100 - Number(/C ([\d.-]+),/.exec(d)![1]);
    expect(reach(near)).toBeGreaterThanOrEqual(24);
    expect(reach(far)).toBeGreaterThan(reach(near));
    expect(reach(far)).toBeLessThanOrEqual(40);
  });
});

describe('arrowPath', () => {
  it('points into the bracket from the side the line arrives on', () => {
    expect(arrowPath(100, 10, Position.Left)).toBe('M 100,10 L 94,7 L 94,13 Z');
    expect(arrowPath(100, 10, Position.Right)).toBe('M 100,10 L 106,7 L 106,13 Z');
  });
});

describe('ImportChainEdge', () => {
  it('says which file imports which, through which files, and on what terms', () => {
    const props = {
      id: 'e', source: 'a', target: 'b',
      sourceX: 0, sourceY: 0, targetX: 0, targetY: 80,
      sourcePosition: Position.Left, targetPosition: Position.Left,
      data: { from: 'src/app.css', to: 'tokens/colors.css', via: ['src/index.css'], layer: 'tokens', conditions: 'print', loop: true },
    } as unknown as Parameters<typeof ImportChainEdge>[0];
    render(<svg><ImportChainEdge {...props} /></svg>);
    expect(screen.getByTestId('import-chain').querySelector('title')!.textContent)
      .toBe('app.css imports colors.css, by way of index.css, into layer tokens, only for print');
  });
});

describe('importChainCopy.line', () => {
  it('names an anonymous layer as such', () => {
    expect(importChainCopy.line('a.css', 'b.css', [], '')).toBe('a.css imports b.css, into an anonymous layer');
  });
});
