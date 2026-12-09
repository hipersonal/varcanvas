import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { SORT_ICON, ArrowDownCode } from './SortIcons';
import { SORT_MODE_CYCLE } from '../types';

describe('SORT_ICON', () => {
  it('has an icon for every sort mode, each one different, so the button says which order it is in', () => {
    const icons = SORT_MODE_CYCLE.map(mode => SORT_ICON[mode]);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(SORT_MODE_CYCLE.length);
  });

  it('draws Explicit\'s own icon like a lucide one: 24 box, currentColor, an arrow and two chevrons', () => {
    const { container } = render(<ArrowDownCode />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg.querySelectorAll('path')).toHaveLength(4);
  });
});
