import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/ui/App';

// The sample graph (outside Figma): a set `color-blue`, and `brand-primary` and `btn-bg` aliasing it.
// The rules are the VS Code app's (utils/tokenSearch.ts); these check the plugin wires them.

const field = () => screen.getByRole('textbox', { name: /filter tokens by name/i });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const commit = () => fireEvent.keyDown(field(), { key: 'Enter' });
const shown = (name: string) => screen.queryByText(name) !== null;

describe('the search field', () => {
  it('is in the header, with the same words as the VS Code app', () => {
    render(<App />);
    expect(field()).toHaveAttribute('placeholder', 'Filter tokens by name…');
  });

  it('shows everything until a keyword is committed', () => {
    render(<App />);
    type('btn');
    expect(shown('Variables/brand-primary')).toBe(true);
    expect(shown('Variables/btn-bg')).toBe(true);
  });

  it('keeps only the cards that match once Enter commits a keyword', () => {
    render(<App />);
    type('btn'); commit();
    expect(shown('Variables/btn-bg')).toBe(true);
    expect(shown('Variables/brand-primary')).toBe(false);
    expect(shown('Variables/color-blue')).toBe(false);
    expect(screen.getByText('btn')).toBeInTheDocument();   // the chip
  });

  it('commits on a comma, and combines keywords with OR', () => {
    render(<App />);
    type('btn,#004db3,');   // a name, and a value that only the blue set has
    expect(shown('Variables/btn-bg')).toBe(true);
    expect(shown('Variables/color-blue')).toBe(true);
    expect(shown('Variables/brand-primary')).toBe(false);
  });

  it('matches a value as well as a name, and a set by one of its members', () => {
    render(<App />);
    type('#004db3'); commit();    // a member of the blue set
    expect(shown('Variables/color-blue')).toBe(true);
    expect(shown('Variables/btn-bg')).toBe(false);
  });

  it('commits on leaving the field', () => {
    render(<App />);
    type('btn');
    fireEvent.blur(field());
    expect(shown('Variables/brand-primary')).toBe(false);
  });

  it('brings a card back when its keyword is removed, with the chip or with Backspace', () => {
    render(<App />);
    type('btn'); commit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove "btn"' }));
    expect(shown('Variables/brand-primary')).toBe(true);

    type('btn'); commit();
    expect(shown('Variables/brand-primary')).toBe(false);
    fireEvent.keyDown(field(), { key: 'Backspace' });
    expect(shown('Variables/brand-primary')).toBe(true);
  });
});
