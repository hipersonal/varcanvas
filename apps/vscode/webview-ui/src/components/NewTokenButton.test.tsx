import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { NewTokenButton } from './NewTokenButton';

describe('NewTokenButton', () => {
  it('is a real button with a name, so it takes focus and the keyboard', () => {
    render(<NewTokenButton width={240} onClick={() => {}} />);
    const btn = screen.getByRole('button', { name: 'New token' });
    expect(btn.tagName).toBe('BUTTON');
    expect(btn).toHaveClass('new-token-btn');
  });

  it('takes its width in canvas px through a custom property, not a fixed style', () => {
    render(<NewTokenButton width={312} onClick={() => {}} />);
    const btn = screen.getByRole('button');
    expect(btn.style.getPropertyValue('--new-token-btn-width')).toBe('312px');
    expect(btn.style.width).toBe('');
    expect(btn.style.height).toBe('');
  });

  it('says where the token will go when the caller names it', () => {
    render(<NewTokenButton width={240} label="New token at the top of the column" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'New token at the top of the column' })).toBeInTheDocument();
  });

  it('reports a click and does not start a pan of the pane', () => {
    const onClick = vi.fn();
    const onPaneMouseDown = vi.fn();
    render(<div onMouseDown={onPaneMouseDown}><NewTokenButton width={240} onClick={onClick} /></div>);
    const btn = screen.getByRole('button');
    fireEvent.mouseDown(btn);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onPaneMouseDown).not.toHaveBeenCalled();
  });
});
