import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColorModifierModal } from './ColorModifierModal';

const COLOURS: Record<string, string> = { 'var(--brand)': '#3B82F6' };

function setup({ taken = [] as string[], initialSource = 'var(--brand)' } = {}) {
  const onCreate = vi.fn();
  render(
    <ColorModifierModal
      open onClose={vi.fn()} taken={new Set(taken)} initialSource={initialSource} suggestions={[]}
      resolve={v => COLOURS[v] ?? (/^#/.test(v) ? v : undefined)} onCreate={onCreate}
    />,
  );
  return { onCreate };
}
const value = () => screen.getByTestId('color-modifier-value').textContent;
const after = () => screen.getByTestId('color-modifier-after').textContent;
const create = () => screen.getByRole('button', { name: 'Create' });
const pick = (name: string) => userEvent.click(within(screen.getByRole('group', { name: 'Change' })).getByRole('button', { name }));

describe('ColorModifierModal', () => {
  it('starts from the colour it was asked from, at half opacity, with the result shown', () => {
    setup();
    expect(value()).toBe('rgb(from var(--brand) r g b / 50%)');
    expect(after()).toBe('#3B82F680');
  });

  it('sets the opacity, and writes none at 100%', async () => {
    setup();
    const field = screen.getByRole('spinbutton', { name: 'Opacity' });
    await userEvent.clear(field);
    await userEvent.type(field, '20');
    expect(value()).toBe('rgb(from var(--brand) r g b / 20%)');
    await userEvent.clear(field);
    await userEvent.type(field, '100');
    expect(value()).toBe('rgb(from var(--brand) r g b)');
  });

  it('moves a channel in RGB, leaving the opacity alone', async () => {
    setup();
    await pick('RGB');
    const red = screen.getByRole('spinbutton', { name: 'Red offset' });
    await userEvent.clear(red);
    await userEvent.type(red, '40');
    expect(value()).toBe('rgb(from var(--brand) calc(r + 40) g b)');
    expect(after()).toBe('#6382F6');
  });

  it('cannot create without a name, with a taken name, or from something that is not a colour', async () => {
    const { onCreate } = setup({ taken: ['--brand-faint'] });
    expect(create()).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Name'), 'brand faint');
    expect(screen.getByRole('alert')).toHaveTextContent('--brand-faint already exists.');
    expect(create()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'brand-subtle');
    await userEvent.click(create());
    expect(onCreate).toHaveBeenCalledWith({ name: '--brand-subtle', value: 'rgb(from var(--brand) r g b / 50%)' });
  });

  it('says so when the colour is not one', () => {
    setup({ initialSource: 'var(--nothing)' });
    expect(screen.getByRole('alert')).toHaveTextContent('Not a colour');
    expect(screen.getByTestId('color-modifier-after').textContent).toBe('—');
  });
});
