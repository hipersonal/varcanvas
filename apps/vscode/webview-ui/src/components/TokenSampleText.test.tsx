import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { TokenSampleText } from './TokenSampleText';

// Traced from design-system/assets/token-sample-text-fallback.svg — the
// stand-in sample for font/text tokens until live specimens are decided.

describe('TokenSampleText', () => {
  const svgOf = (c: HTMLElement) => c.querySelector('svg') as SVGElement;

  it('inherits the surrounding colour, so it survives dark mode', () => {
    // The source asset has fill="black" baked in; every path here must defer
    // to the card's own text colour instead.
    const { container } = render(<TokenSampleText />);
    const fills = [...container.querySelectorAll('path')].map(p => p.getAttribute('fill'));
    expect(fills.length).toBeGreaterThan(0);
    expect(fills.every(f => f === 'currentColor')).toBe(true);
  });

  it('keeps the asset’s proportions at any size', () => {
    const { container } = render(<TokenSampleText size={24} />);
    const svg = svgOf(container);
    expect(svg.getAttribute('height')).toBe('24');
    expect(svg.getAttribute('width')).toBe('38');       // 24 × 19/12
    expect(svg.getAttribute('viewBox')).toBe('0 0 19 12');
  });

  it('is decorative by default — the card already names the token', () => {
    const { container } = render(<TokenSampleText />);
    expect(svgOf(container).getAttribute('aria-hidden')).toBe('true');
  });

  it('takes a name when it stands alone', () => {
    const { container } = render(<TokenSampleText label="Font token" />);
    const svg = svgOf(container);
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Font token');
    expect(svg.getAttribute('aria-hidden')).toBeNull();
  });
});
