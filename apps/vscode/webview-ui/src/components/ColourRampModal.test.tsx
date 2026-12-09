import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColourRampModal, RangeSlider } from './ColourRampModal';

function setup(props: Partial<React.ComponentProps<typeof ColourRampModal>> = {}) {
  const onGenerate = vi.fn();
  render(<ColourRampModal open onClose={vi.fn()} initialSeed="#006EFF" onGenerate={onGenerate} {...props} />);
  return { onGenerate };
}
const group = (name: string) => screen.getByRole('group', { name });
const pick = async (name: string, option: string) => userEvent.click(within(group(name)).getByRole('button', { name: option }));
const opacityChips = () => screen.queryAllByTitle(/% opaque/);

describe('ColourRampModal — what was cut', () => {
  it('offers Step Count but no colour Curve control', () => {
    setup();
    expect(screen.getByText('Step Count')).toBeInTheDocument();
    expect(screen.queryByText('Curve')).not.toBeInTheDocument();
  });
});

describe('ColourRampModal — transparency', () => {
  it('starts opaque: no opacity on the steps, and the fade controls are inert', () => {
    setup();
    expect(opacityChips()).toHaveLength(0);
    expect(group('Transparency')).not.toHaveAttribute('aria-disabled');
    expect(group('Transparency across steps')).toHaveAttribute('aria-disabled', 'true');
    expect(group('Transparency curve')).toHaveAttribute('aria-disabled', 'true');
  });

  it('turns the fade controls on with Shaded', async () => {
    setup();
    await pick('Transparency', 'Shaded');
    expect(group('Transparency across steps')).not.toHaveAttribute('aria-disabled');
    expect(group('Transparency curve')).not.toHaveAttribute('aria-disabled');
  });

  it('fades the ramp from opaque to the bottom of the range when transparency increases', async () => {
    setup();
    await pick('Transparency', 'Shaded');
    const chips = opacityChips().map(c => c.textContent);
    expect(chips[0]).toBe('100%');
    expect(chips[chips.length - 1]).toBe('10%');
    expect(chips).toHaveLength(10);
  });

  it('reverses the fade when transparency decreases', async () => {
    setup();
    await pick('Transparency', 'Shaded');
    await pick('Transparency across steps', 'Decreases');
    const chips = opacityChips().map(c => c.textContent);
    expect(chips[0]).toBe('10%');
    expect(chips[chips.length - 1]).toBe('100%');
  });

  it('holds one opacity on every step when flat, and drops the curve and the range', async () => {
    setup();
    await pick('Transparency', 'Shaded');
    await pick('Transparency across steps', 'Flat');
    expect(new Set(opacityChips().map(c => c.textContent))).toEqual(new Set(['100%']));
    expect(group('Transparency curve')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Opacity')).toBeInTheDocument();
    expect(screen.queryByRole('slider', { name: 'Opacity range minimum' })).not.toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Opacity value' })).toBeInTheDocument();
  });

  it('keeps the seed colour in every step in Flat mode', async () => {
    setup();
    await pick('Transparency', 'Flat');
    const hexes = screen.getAllByText(/^#[0-9A-F]{6}([0-9A-F]{2})?$/).map(e => e.textContent!);
    const stepHexes = hexes.filter(h => h.startsWith('#006EFF'));
    expect(stepHexes.length).toBeGreaterThanOrEqual(10);
    expect(stepHexes).toContain('#006EFF');       // fully opaque first step
    expect(stepHexes).toContain('#006EFF1A');     // 10% last step
  });

  it('shows the two ends of the range, and a single value once flat', async () => {
    setup();
    await pick('Transparency', 'Shaded');
    expect(screen.getByText('10% – 100%')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Opacity range minimum' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Opacity range maximum' })).toBeInTheDocument();
  });

  it('generates the translucent colours as 8-digit hex', async () => {
    const { onGenerate } = setup();
    await pick('Transparency', 'Flat');
    await userEvent.type(screen.getByPlaceholderText('color-brand'), 'color-fade');
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    const [prefix, ramp] = onGenerate.mock.calls[0];
    expect(prefix).toBe('color-fade');
    expect(ramp[0].hex).toBe('#006EFF');
    expect(ramp[9].hex).toBe('#006EFF1A');
    expect(ramp[9].alpha).toBeCloseTo(0.1);
  });

  it('generates plain opaque shades when transparency is off', async () => {
    const { onGenerate } = setup();
    await userEvent.type(screen.getByPlaceholderText('color-brand'), 'color-brand');
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const ramp = onGenerate.mock.calls[0][1] as Array<{ hex: string }>;
    expect(ramp.every(s => /^#[0-9A-F]{6}$/.test(s.hex))).toBe(true);
  });
});

describe('RangeSlider', () => {
  // jsdom has no layout: give the track a 200px box at x = 0.
  const track = (container: HTMLElement) => {
    const el = container.firstElementChild as HTMLElement;
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 16, right: 200, bottom: 16, x: 0, y: 0, toJSON() {} });
    return el;
  };
  const press = (el: HTMLElement, x: number) =>
    fireEvent(el, Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: x }), { pointerId: 1 }));

  it('moves the nearer thumb', () => {
    const onChange = vi.fn();
    const { container } = render(<RangeSlider label="Opacity range" min={0.1} max={1} onChange={onChange} />);
    press(track(container), 40);                      // 0.2 — nearer the minimum
    expect(onChange).toHaveBeenLastCalledWith({ min: 0.2, max: 1 });
    press(track(container), 160);                     // 0.8 — nearer the maximum
    expect(onChange).toHaveBeenLastCalledWith({ min: 0.1, max: 0.8 });
  });

  it('never lets the thumbs cross', () => {
    const onChange = vi.fn();
    const { container } = render(<RangeSlider label="Opacity range" min={0.4} max={0.6} onChange={onChange} />);
    press(track(container), 150);                     // 0.75 — nearer the maximum, past it
    const { min, max } = onChange.mock.calls[0][0];
    expect(min).toBeLessThanOrEqual(max);
  });

  it('moves only the top of the range when single', () => {
    const onChange = vi.fn();
    const { container } = render(<RangeSlider label="Opacity" min={0.1} max={1} single onChange={onChange} />);
    press(track(container), 20);                      // 0.1 — still moves the max, never the min
    expect(onChange).toHaveBeenLastCalledWith({ min: 0.1, max: 0.1 });
    expect(screen.getAllByRole('slider')).toHaveLength(1);
  });
});

describe('ColourRampModal — the seed shade (VAR-33)', () => {
  const seededAt = () => screen.getByText('SEED').closest('[data-step]')?.getAttribute('data-step');
  const preview = () => screen.getByRole('group', { name: /Preview/ });

  it('puts the seed on 500 unless told otherwise', () => {
    setup();
    expect(seededAt()).toBe('500');
  });

  it('moves the seed with the arrow keys, and stops at the ends', async () => {
    setup();
    preview().focus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(seededAt()).toBe('300');
    await userEvent.keyboard('{ArrowDown}');
    expect(seededAt()).toBe('400');
    for (let i = 0; i < 12; i++) { await userEvent.keyboard('{ArrowUp}'); }
    expect(seededAt()).toBe('50');
  });

  it('opens on the settings it is given', () => {
    setup({ initialParams: { steps: 10, seedStep: 300, spacing: 0.2, curve: 'linear' } });
    expect(seededAt()).toBe('300');
    expect(screen.getByText('0.2')).toBeInTheDocument();
  });

  it('opens with the transparency it is given', () => {
    setup({ initialParams: { steps: 10, seedStep: 500, spacing: 0.5, curve: 'linear', transparency: { mode: 'shades', direction: 'increase', curve: 'linear', min: 0.3, max: 1 } } });
    expect(opacityChips()).toHaveLength(10);
    expect(opacityChips().pop()?.textContent).toBe('30%');
  });

  it('shows the colour as the token\'s, and does not let it be edited', () => {
    setup({ seedToken: '--color-white', initialSeed: '#FFFFFF' });
    expect(screen.getByText('Linked to color-white')).toBeInTheDocument();
    expect(screen.getByDisplayValue('#FFFFFF')).toHaveAttribute('readonly');
  });

  it('hands back what the ramp was made with, so the set can keep it', async () => {
    const onGenerate = vi.fn();
    setup({ onGenerate, initialParams: { steps: 10, seedStep: 300, spacing: 0.2, curve: 'linear' } });
    await userEvent.type(screen.getByPlaceholderText('color-brand'), 'color-blue');
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const [prefix, ramp, used] = onGenerate.mock.calls[0];
    expect(prefix).toBe('color-blue');
    expect(ramp.find((s: { isSeed: boolean }) => s.isSeed).step).toBe(300);
    expect(used.seedColour).toBe('#006EFF');
    expect(used.params).toMatchObject({ steps: 10, seedStep: 300, spacing: 0.2, curve: 'linear' });
    expect(used.params.stepNames).toHaveLength(10);
    expect(used.params.transparency).toBeUndefined();
  });
});

describe('ColourRampModal — the plotted ramp', () => {
  const dots = () => document.querySelectorAll('svg:not(.lucide) circle');

  it('plots the ramp over the picker', () => {
    setup();
    expect(dots()).toHaveLength(10);
  });

  it('still plots it while the seed is a token\'s colour, with the picker left read-only', () => {
    setup({ seedToken: '--color-white', initialSeed: '#3B82F6' });
    expect(dots()).toHaveLength(10);
    expect(screen.getByText('HEX').closest('div')?.parentElement).toHaveStyle({ pointerEvents: 'none' });
  });
});

describe('ColourRampModal — the plotted line', () => {
  it('joins the ramp with a line whose points are numbers (an SVG polyline takes no percentages)', () => {
    setup();
    const points = document.querySelector('[data-testid="ramp-line"]')?.getAttribute('points') ?? '';
    const pairs = points.trim().split(/\s+/);
    expect(pairs).toHaveLength(10);
    expect(pairs.every(p => /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(p))).toBe(true);
  });
});

describe('ColourRampModal — dragging the ramp ends', () => {
  /** The picker's square, given a size jsdom does not lay out. */
  const sizedSquare = () => {
    const square = screen.getByTestId('ramp-line').closest('div[style*="crosshair"]') as HTMLElement;
    square.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
    return square;
  };
  const generated = (onGenerate: ReturnType<typeof vi.fn>) => onGenerate.mock.calls[0][0];
  const click = () => userEvent.click(screen.getByRole('button', { name: /^generate/i }));

  it('offers a handle on the lightest and the darkest sample, not on the seed', () => {
    setup();
    expect(screen.getByTestId('ramp-end-light')).toBeInTheDocument();
    expect(screen.getByTestId('ramp-end-dark')).toBeInTheDocument();
  });

  it('has no handle on an end that is the seed', async () => {
    setup();
    const rows = [...document.querySelectorAll<HTMLElement>('[data-step]')];
    fireEvent.pointerDown(rows[rows.length - 1], { clientY: 9999, buttons: 1, pointerId: 1 });
    expect(screen.queryByTestId('ramp-end-dark')).not.toBeInTheDocument();
    expect(screen.getByTestId('ramp-end-light')).toBeInTheDocument();
  });

  it('shows no handle while the picker is read-only', () => {
    setup({ seedToken: '--color-white', initialSeed: '#3B82F6' });
    expect(screen.queryByTestId('ramp-end-light')).not.toBeInTheDocument();
  });

  it('moves the end to where the handle is dragged, and does not move the seed', () => {
    setup();
    sizedSquare();
    const before = [...document.querySelectorAll('[data-step]')].map(r => r.textContent);
    fireEvent.pointerDown(screen.getByTestId('ramp-end-dark'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent(window, new PointerEvent('pointermove', { clientX: 100, clientY: 100 }));
    fireEvent(window, new PointerEvent('pointerup'));
    expect([...document.querySelectorAll('[data-step]')].map(r => r.textContent)).not.toEqual(before);
    expect(screen.getByDisplayValue('#006EFF')).toBeInTheDocument();
  });

  /** Generate with prefix `blue`, and what the modal reports having used. */
  const generateUsed = async (onGenerate: ReturnType<typeof vi.fn>) => {
    await userEvent.type(screen.getAllByRole('textbox')[0], 'blue');
    await userEvent.click(screen.getByRole('button', { name: /^generate/i }));
    return onGenerate.mock.calls[0][2].params;
  };
  const dragDarkEnd = () => {
    fireEvent.pointerDown(screen.getByTestId('ramp-end-dark'), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent(window, new PointerEvent('pointerup'));
  };

  it('saves nothing for the ends until one is dragged', async () => {
    const { onGenerate } = setup();
    const params = await generateUsed(onGenerate);
    expect(params).not.toHaveProperty('lightEnd');
    expect(params).not.toHaveProperty('darkEnd');
  });

  it('saves the dragged end with the parameters', async () => {
    const { onGenerate } = setup();
    sizedSquare();
    dragDarkEnd();
    const params = await generateUsed(onGenerate);
    expect(typeof params.darkEnd).toBe('number');
    expect(params).not.toHaveProperty('lightEnd');
  });

  it('opens on the ends a set was made with', async () => {
    const { onGenerate } = setup({ initialParams: { steps: 10, seedStep: 500, spacing: 0.5, curve: 'linear', lightEnd: 0.9, darkEnd: 0.25 } });
    const params = await generateUsed(onGenerate);
    expect(params.lightEnd).toBe(0.9);
    expect(params.darkEnd).toBe(0.25);
  });

  it('sets both ends back to what Spacing makes when the slider moves', async () => {
    const { onGenerate } = setup({ initialParams: { steps: 10, seedStep: 500, spacing: 0.5, curve: 'linear', lightEnd: 0.9, darkEnd: 0.25 } });
    const slider = screen.getByText('Spacing').closest('div[style*="flex-direction: column"]')!.lastElementChild as HTMLElement;
    slider.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 16, right: 100, bottom: 16, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(slider, { clientX: 80, clientY: 8, pointerId: 1 });
    fireEvent(window, new PointerEvent('pointerup'));
    const params = await generateUsed(onGenerate);
    expect(params.spacing).toBeCloseTo(0.8, 1);
    expect(params).not.toHaveProperty('lightEnd');
    expect(params).not.toHaveProperty('darkEnd');
  });
});

describe('ColourRampModal — closing after a regeneration', () => {
  it('does not fail when the set it was opened on, of an uncommon count, goes as it closes', () => {
    const target = { prefix: '--brand', tokens: [100, 500, 900].map(step => ({ name: `--brand-${step}`, step, hex: '#1683ff' })) };
    const { rerender } = render(<ColourRampModal open onClose={() => {}} regenerate={target} />);
    expect(() => rerender(<ColourRampModal open={false} onClose={() => {}} />)).not.toThrow();
  });
});
