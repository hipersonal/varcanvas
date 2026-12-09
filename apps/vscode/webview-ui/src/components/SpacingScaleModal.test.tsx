import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SpacingScaleModal, type SpacingRegenerateTarget } from './SpacingScaleModal';

const ratio = () => screen.getByRole('textbox', { name: 'Ratio' });

function setRatio(text: string) {
  return userEvent.clear(ratio()).then(() => userEvent.type(ratio(), `${text}{Enter}`));
}

/** 2px, ratio 2, ten steps — regenerated over a set that already has those ten. */
const TARGET: SpacingRegenerateTarget = {
  prefix: '--spacing',
  tokens: [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024].map(v => ({ name: `--spacing-${v}`, step: v, value: v, unit: 'px' as const })),
};

function regenerate() {
  const onRegenerate = vi.fn();
  render(<SpacingScaleModal open onClose={vi.fn()} regenerate={TARGET} onRegenerate={onRegenerate} />);
  return { onRegenerate, run: () => userEvent.click(screen.getByRole('button', { name: 'Regenerate' })) };
}

const valuesOf = (fn: ReturnType<typeof vi.fn>) => (fn.mock.calls[0][1] as Array<{ value: number }>).map(s => s.value);

describe('SpacingScaleModal — ratio', () => {
  it('gives exact powers of two for base 2 and ratio 2', async () => {
    const { onRegenerate, run } = regenerate();
    expect(ratio()).toHaveValue('2.00');
    await run();
    expect(valuesOf(onRegenerate)).toEqual([2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]);
  });

  it('takes a typed ratio, kept to the two decimals it shows', async () => {
    const { onRegenerate, run } = regenerate();
    await setRatio('2.0049');
    expect(ratio()).toHaveValue('2.00');
    await run();
    expect(valuesOf(onRegenerate).at(-1)).toBe(1024);
  });

  it('keeps a typed ratio within the slider\'s range, and puts back text that is not a number', async () => {
    regenerate();
    await setRatio('9');
    expect(ratio()).toHaveValue('4.00');
    await setRatio('abc');
    expect(ratio()).toHaveValue('4.00');
  });

  it('steps by 0.01 with the arrow keys, and by 0.1 with Shift', async () => {
    regenerate();
    await userEvent.click(ratio());
    await userEvent.keyboard('{ArrowUp}');
    expect(ratio()).toHaveValue('2.01');
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(ratio()).toHaveValue('1.91');
  });

  it('cannot be edited when the scale type takes no ratio', async () => {
    regenerate();
    await userEvent.click(within(screen.getByText('Scale Type').parentElement!).getByRole('button', { name: 'Linear' }));
    expect(ratio()).toBeDisabled();
  });
});

describe('SpacingScaleModal — units on offer', () => {
  it('shows the unit choice where there is more than one, and leaves it out for one', () => {
    const { rerender } = render(<SpacingScaleModal open onClose={() => {}} />);
    expect(screen.getByText('Unit')).toBeInTheDocument();
    rerender(<SpacingScaleModal open onClose={() => {}} units={['px']} />);
    expect(screen.queryByText('Unit')).not.toBeInTheDocument();
  });

  it('generates in the one unit offered', () => {
    const onGenerate = vi.fn();
    render(<SpacingScaleModal open onClose={() => {}} units={['px']} onGenerate={onGenerate} />);
    fireEvent.change(screen.getByPlaceholderText('space-brand'), { target: { value: 'gap' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(onGenerate).toHaveBeenCalledWith('gap', expect.any(Array), 'px');
  });
});
