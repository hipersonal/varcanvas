import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColourEditModal } from './ColourEditModal';

function setup(value: string, onApply = vi.fn()) {
  const onClose = vi.fn();
  render(<ColourEditModal open onClose={onClose} token={{ name: '--brand', value }} onApply={onApply} />);
  return { onApply, onClose, input: screen.getByLabelText('Colour') as HTMLInputElement };
}
const type = (input: HTMLInputElement, text: string) => fireEvent.change(input, { target: { value: text } });
const apply = () => screen.getByRole('button', { name: 'Apply' });

describe('ColourEditModal', () => {
  it('opens on the token as written, with nothing to apply yet', () => {
    const { input } = setup('#006eff');
    expect(screen.getByText('Edit Color')).toBeInTheDocument();
    expect(input.value).toBe('#006eff');
    expect(apply()).toBeDisabled();
  });

  it('shows the token it is editing, read-only', () => {
    setup('#006eff');
    const field = screen.getByDisplayValue('--brand') as HTMLInputElement;
    expect(field.readOnly).toBe(true);
  });

  it('applies the new colour in the notation the token was written in', async () => {
    const { input, onApply, onClose } = setup('#006eff');
    type(input, '#ff0000');
    expect(apply()).toBeEnabled();
    await userEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith('--brand', '#ff0000');   // lowercase stays lowercase
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps an rgb() token as rgb()', async () => {
    const { input, onApply } = setup('rgb(0, 110, 255)');
    type(input, '#ff0000');
    await userEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith('--brand', 'rgb(255, 0, 0)');
  });

  it('writes another notation when asked to', async () => {
    const { input, onApply } = setup('#006eff');
    type(input, '#ff0000');
    await userEvent.click(screen.getByRole('button', { name: 'RGB' }));
    await userEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith('--brand', 'rgb(255, 0, 0)');
  });

  it('keeps the opacity of a translucent colour', async () => {
    const { input, onApply } = setup('#006eff80');
    expect(screen.getByText(/Opacity 50% is kept/)).toBeInTheDocument();
    type(input, '#ff0000');
    await userEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith('--brand', '#ff000080');
  });

  it('will not apply something that is not a colour', () => {
    const { input } = setup('#006eff');
    type(input, 'not-a-colour');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(apply()).toBeDisabled();
    expect(screen.getByText(/Not a colour/)).toBeInTheDocument();
  });

  it('will not apply the colour it started with', () => {
    const { input } = setup('#006eff');
    type(input, '#006EFF');
    expect(apply()).toBeDisabled();
  });

  it('lists the new colour in every notation', () => {
    const { input } = setup('#006eff');
    type(input, '#ffffff');
    expect(screen.getByText('rgb(255, 255, 255)')).toBeInTheDocument();
    expect(screen.getByText(/^oklch\(1 0 /)).toBeInTheDocument();
  });

  it('cancels without applying', async () => {
    const { input, onApply, onClose } = setup('#006eff');
    type(input, '#ff0000');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
