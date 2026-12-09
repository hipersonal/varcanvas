import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LinkChain } from './LinkChain';

const t = (name: string, rawValue: string, extra: Record<string, unknown> = {}) => ({
  name, rawValue, refs: [...rawValue.matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]), ...extra,
});
const blue = t('--blue', '#1683ff', { sampleColor: '#1683ff', displayName: 'Global/blue' });
const brand = t('--brand', 'var(--blue)', { sampleColor: '#1683ff' });
const button = t('--button', 'var(--brand)');
const hover = t('--hover', 'var(--button)');
const tokens = [blue, brand, button, hover];
const rows = () => within(screen.getByRole('list', { name: 'Link chain' })).getAllByRole('listitem');

describe('LinkChain', () => {
  it('runs from where the value is held, through the token, to what takes it, deeper ones indented', () => {
    render(<LinkChain token={brand} tokens={tokens} />);
    expect(rows().map(r => r.textContent)).toEqual(['Global/blue#1683ff', 'brand', 'button', 'hover']);
    expect(rows()[1]).toHaveAttribute('aria-current', 'true');
    expect(rows()[3].style.paddingLeft).toContain('1 *');                 // a level deeper than button
  });

  it('shows the value on the token itself when it holds it', () => {
    render(<LinkChain token={blue} tokens={tokens} />);
    expect(rows()[0].textContent).toBe('Global/blue#1683ff');
  });

  it('pans to the other steps, not to the token itself', () => {
    const onFocus = vi.fn();
    render(<LinkChain token={brand} tokens={tokens} onFocus={onFocus} />);
    fireEvent.click(screen.getByText('hover').closest('button')!);
    expect(onFocus).toHaveBeenCalledWith('--hover');
    expect(rows()[1].querySelector('button')).toBeNull();
  });

  it('marks a link to a token that is not there, and does not offer to follow it', () => {
    const lost = t('--lost', 'var(--gone)');
    render(<LinkChain token={lost} tokens={[lost]} onFocus={() => {}} />);
    expect(screen.getByTitle('gone is not in the file')).toBeInTheDocument();
    expect(rows()[0].querySelector('button')).toBeNull();
  });

  it('says how long the chain is each way', () => {
    render(<LinkChain token={brand} tokens={tokens} />);
    expect(screen.getByText('1 link up · 2 variables take its value')).toBeInTheDocument();
  });
});
