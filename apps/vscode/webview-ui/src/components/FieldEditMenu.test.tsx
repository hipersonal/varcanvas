import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FieldEditMenu } from './FieldEditMenu';

let clipboard = '';
beforeEach(() => {
  clipboard = '';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async (t: string) => { clipboard = t; }), readText: vi.fn(async () => clipboard) },
  });
  (document as unknown as { execCommand?: unknown }).execCommand = undefined;
});

function mount(value = 'brand-primary', selection: [number, number] = [0, 5]) {
  const onCardMenu = vi.fn();
  render(
    <div onContextMenu={onCardMenu}>
      <input aria-label="name" defaultValue={value} />
      <FieldEditMenu />
    </div>,
  );
  const input = screen.getByLabelText('name') as HTMLInputElement;
  input.focus();
  input.setSelectionRange(...selection);
  return { input, onCardMenu };
}

describe('FieldEditMenu', () => {
  it('opens on a right-click in a text field, in place of whatever the surroundings would open', () => {
    const { input, onCardMenu } = mount();
    fireEvent.contextMenu(input);
    for (const name of ['Cut', 'Copy', 'Paste', 'Select all']) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(onCardMenu).not.toHaveBeenCalled();
  });

  it('copies, cuts, pastes and selects all, and the field keeps its focus throughout', async () => {
    const { input } = mount();
    fireEvent.contextMenu(input);
    fireEvent.mouseDown(screen.getByRole('button', { name: /Copy/ }));   // does not take focus from the field
    expect(document.activeElement).toBe(input);
    fireEvent.click(screen.getByRole('button', { name: /Copy/ }));
    await vi.waitFor(() => expect(clipboard).toBe('brand'));

    fireEvent.contextMenu(input);
    fireEvent.click(screen.getByRole('button', { name: /Cut/ }));
    await vi.waitFor(() => expect(input.value).toBe('-primary'));

    clipboard = 'sepia';
    input.setSelectionRange(0, 0);
    fireEvent.contextMenu(input);
    fireEvent.click(screen.getByRole('button', { name: /Paste/ }));
    await vi.waitFor(() => expect(input.value).toBe('sepia-primary'));

    fireEvent.contextMenu(input);
    fireEvent.click(screen.getByRole('button', { name: /Select all/ }));
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 13]);
  });

  it('leaves out what cannot apply: Cut and Copy with nothing selected, Paste in a read-only field', () => {
    const { input } = mount('brand', [2, 2]);
    fireEvent.contextMenu(input);
    expect(screen.getByRole('button', { name: /Cut/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Copy/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Select all/ })).toBeEnabled();
    fireEvent.keyDown(input, { key: 'Escape' });
    input.readOnly = true;
    fireEvent.contextMenu(input);
    expect(screen.getByRole('button', { name: /Paste/ })).toBeDisabled();
  });

  it('closes on Escape, which the field would otherwise keep for itself', () => {
    const { input } = mount();
    fireEvent.contextMenu(input);
    expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /Copy/ })).toBeNull();
  });

  it('is not there for anything that is not a text field', () => {
    mount();
    fireEvent.contextMenu(document.body);
    expect(screen.queryByRole('button', { name: /Paste/ })).toBeNull();
  });
});
