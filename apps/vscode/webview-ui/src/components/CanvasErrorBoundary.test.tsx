import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import { canvasError } from '../utils/errorCopy';

let broken = true;
function Canvas() {
  if (broken) { throw new Error('graph has no root'); }
  return <p>drawn</p>;
}

describe('CanvasErrorBoundary', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => { broken = true; quiet.mockClear(); });

  it('shows what went wrong instead of an empty panel', () => {
    render(<CanvasErrorBoundary><Canvas /></CanvasErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(canvasError.title);
    expect(screen.getByText('graph has no root')).toBeInTheDocument();
  });

  it('draws again on Try again, once the cause is gone', () => {
    render(<CanvasErrorBoundary><Canvas /></CanvasErrorBoundary>);
    broken = false;
    fireEvent.click(screen.getByRole('button', { name: canvasError.retry }));
    expect(screen.getByText('drawn')).toBeInTheDocument();
  });

  it('hands over to the host when it can start the view again', () => {
    const onReload = vi.fn();
    render(<CanvasErrorBoundary onReload={onReload}><Canvas /></CanvasErrorBoundary>);
    fireEvent.click(screen.getByRole('button', { name: canvasError.reload }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it('draws its children as they are while nothing is wrong', () => {
    broken = false;
    function Counter() { const [n] = useState(1); return <span>{n}</span>; }
    render(<CanvasErrorBoundary><Counter /></CanvasErrorBoundary>);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
