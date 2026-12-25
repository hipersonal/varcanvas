import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StartupModal } from './StartupModal';

const css = () => screen.getByRole('button', { name: /^CSS/ });
const stealth = () => screen.getByLabelText('Stealth mode');

describe('StartupModal — Stealth mode', () => {
  it('is offered under the sources, off, and does not stand in for choosing one', () => {
    render(<StartupModal open onClose={() => {}} onSubmit={() => {}} />);
    expect(stealth()).not.toBeChecked();
    fireEvent.click(stealth());
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
  });

  it('is sent with the source chosen', () => {
    const onSubmit = vi.fn();
    render(<StartupModal open onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.click(css());
    fireEvent.click(stealth());
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmit).toHaveBeenCalledWith('css', true);
  });

  it('can be changed on its own when the project is set up already', () => {
    const onSubmit = vi.fn();
    render(<StartupModal open onClose={() => {}} onSubmit={onSubmit} currentSource="css" currentStealth />);
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(stealth()).toBeChecked();
    expect(save).toBeDisabled();
    fireEvent.click(stealth());
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith('css', false);
  });

  it('starts from what is saved each time it opens', () => {
    const at = (open: boolean) => <StartupModal open={open} onClose={() => {}} onSubmit={() => {}} currentSource="css" />;
    const { rerender } = render(at(true));
    fireEvent.click(stealth());
    rerender(at(false));
    rerender(at(true));
    expect(stealth()).not.toBeChecked();
  });
});
