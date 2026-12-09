import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip } from './Tooltip';
import { HelpTip } from './HelpTip';

const tip = () => screen.queryByRole('tooltip');
afterEach(() => vi.restoreAllMocks());

describe('Tooltip', () => {
  it('opens on hover after the delay, and closes when the pointer leaves', async () => {
    render(<Tooltip content="Locks the isolation" enterDelay={0}><button>Lock</button></Tooltip>);
    expect(tip()).toBeNull();
    await userEvent.hover(screen.getByRole('button', { name: 'Lock' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Locks the isolation');
    await userEvent.unhover(screen.getByRole('button', { name: 'Lock' }));
    await waitFor(() => expect(tip()).toBeNull());
  });

  it('does not open before the delay has passed', async () => {
    render(<Tooltip content="Slow" enterDelay={400}><button>Go</button></Tooltip>);
    await userEvent.hover(screen.getByRole('button'));
    expect(tip()).toBeNull();
    expect(await screen.findByRole('tooltip', undefined, { timeout: 1000 })).toBeInTheDocument();
  });

  it('opens at once on keyboard focus, and describes the focused element', async () => {
    render(<Tooltip content="Explains it"><button>Go</button></Tooltip>);
    await userEvent.tab();
    const bubble = await screen.findByRole('tooltip');
    expect(screen.getByRole('button')).toHaveAttribute('aria-describedby', bubble.id);
    await userEvent.tab();
    await waitFor(() => expect(tip()).toBeNull());
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-describedby');
  });

  it('closes on Escape', async () => {
    render(<Tooltip content="Explains it"><button>Go</button></Tooltip>);
    await userEvent.tab();
    await screen.findByRole('tooltip');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(tip()).toBeNull());
  });

  it('stays open while the pointer is on the bubble', async () => {
    render(<Tooltip content="Select me" enterDelay={0}><button>Go</button></Tooltip>);
    await userEvent.hover(screen.getByRole('button'));
    const bubble = await screen.findByRole('tooltip');
    await userEvent.unhover(screen.getByRole('button'));
    await userEvent.hover(bubble);
    await new Promise(r => setTimeout(r, 250));
    expect(tip()).toBeInTheDocument();
  });

  it('opens on the side asked for, with an arrow', async () => {
    // jsdom has no layout: put the anchor mid-screen so every side has room.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 400, top: 300, width: 16, height: 16, right: 416, bottom: 316, x: 400, y: 300, toJSON() {} });
    render(<Tooltip content="x" placement="left"><button>Go</button></Tooltip>);
    await userEvent.tab();
    const bubble = await screen.findByRole('tooltip');
    await waitFor(() => expect(bubble).toHaveStyle({ visibility: 'visible' }));
    expect(bubble).toHaveClass('tooltip--left');
    expect(bubble.querySelector('.tooltip__arrow')).not.toBeNull();
  });

  it('can do without the arrow', async () => {
    render(<Tooltip content="x" arrow={false}><button>Go</button></Tooltip>);
    await userEvent.tab();
    await screen.findByRole('tooltip');
    expect(document.querySelector('.tooltip__arrow')).toBeNull();
  });

  it('shows nothing for empty content or while disabled, and leaves the children alone', async () => {
    const { rerender } = render(<Tooltip content=""><button>Go</button></Tooltip>);
    await userEvent.tab();
    expect(tip()).toBeNull();
    rerender(<Tooltip content="x" disabled><button>Go</button></Tooltip>);
    await userEvent.hover(screen.getByRole('button'));
    expect(tip()).toBeNull();
    expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument();
  });

  it('renders inside the themed root so the tokens follow the theme', async () => {
    render(<div data-theme="dark" data-testid="root"><Tooltip content="x"><button>Go</button></Tooltip></div>);
    await userEvent.tab();
    const bubble = await screen.findByRole('tooltip');
    expect(screen.getByTestId('root')).toContainElement(bubble);
  });
});

describe('HelpTip', () => {
  it('is a named button that opens the explanation', async () => {
    render(<HelpTip content="The step the seed colour sits on." label="About the seed shade" />);
    const button = screen.getByRole('button', { name: 'About the seed shade' });
    await userEvent.tab();
    expect(button).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('The step the seed colour sits on.');
  });

  it('has a default name', () => {
    render(<HelpTip content="x" />);
    expect(screen.getByRole('button', { name: 'More information' })).toBeInTheDocument();
  });

  it('draws the circle-question-mark', () => {
    render(<HelpTip content="x" />);
    expect(document.querySelector('svg.lucide-circle-question-mark, svg.lucide-circle-help')).not.toBeNull();
  });
});
