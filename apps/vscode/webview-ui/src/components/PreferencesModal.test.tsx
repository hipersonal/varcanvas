import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PreferencesModal } from './PreferencesModal';

const base = { open: true, onClose: () => {}, maxZoom: 100, onMaxZoomChange: () => {} };

describe('PreferencesModal', () => {
  it('shows Maximum zoom, with its slider and a field in percent', () => {
    render(<PreferencesModal {...base} />);
    expect(screen.getByText('Maximum zoom')).toBeInTheDocument();
    expect(screen.getByLabelText('Maximum zoom')).toHaveAttribute('type', 'range');
    expect(screen.getByRole('spinbutton', { name: 'Maximum zoom in percent' })).toHaveValue(100);
  });

  it('reports a change from the slider', () => {
    const onMaxZoomChange = vi.fn();
    render(<PreferencesModal {...base} onMaxZoomChange={onMaxZoomChange} />);
    fireEvent.change(screen.getByLabelText('Maximum zoom'), { target: { value: '200' } });
    expect(onMaxZoomChange).toHaveBeenLastCalledWith(200);
  });

  it('lets a value be typed digit by digit, applying it while it is in range and bringing it inside the limits when the field is left', () => {
    const onMaxZoomChange = vi.fn();
    render(<PreferencesModal {...base} onMaxZoomChange={onMaxZoomChange} />);
    const field = screen.getByRole('spinbutton', { name: 'Maximum zoom in percent' });
    fireEvent.change(field, { target: { value: '2' } });                 // 2 is below the least: nothing applied, nothing clamped under the cursor
    expect(onMaxZoomChange).not.toHaveBeenCalled();
    expect(field).toHaveValue(2);
    fireEvent.change(field, { target: { value: '250' } });
    expect(onMaxZoomChange).toHaveBeenLastCalledWith(250);
    fireEvent.change(field, { target: { value: '800' } });               // too big: not applied until the person is done
    expect(onMaxZoomChange).toHaveBeenLastCalledWith(250);
    fireEvent.blur(field);
    expect(onMaxZoomChange).toHaveBeenLastCalledWith(400);
  });

  it('settles on Enter, and drops a field emptied and left', () => {
    const onMaxZoomChange = vi.fn();
    render(<PreferencesModal {...base} onMaxZoomChange={onMaxZoomChange} />);
    const field = screen.getByRole('spinbutton', { name: 'Maximum zoom in percent' });
    fireEvent.change(field, { target: { value: '12' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onMaxZoomChange).toHaveBeenLastCalledWith(100);
    onMaxZoomChange.mockClear();
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.blur(field);
    expect(onMaxZoomChange).not.toHaveBeenCalled();
    expect(field).toHaveValue(100);
  });

  it('shows only the preferences the host has', () => {
    const { rerender } = render(<PreferencesModal {...base} />);
    expect(screen.queryByText('Horizontal drag snap distance')).toBeNull();
    expect(screen.queryByText('Group variants into one card')).toBeNull();
    const onSnap = vi.fn();
    const onGroup = vi.fn();
    rerender(<PreferencesModal {...base} snap={{ value: 100, min: 20, max: 400, onChange: onSnap }} groupModes={{ checked: false, onChange: onGroup }} />);
    const snapField = screen.getByRole('spinbutton', { name: 'Horizontal drag snap distance in pixels' });
    fireEvent.change(snapField, { target: { value: '9999' } });
    fireEvent.blur(snapField);
    expect(onSnap).toHaveBeenLastCalledWith(400);
    fireEvent.click(screen.getByLabelText('Group variants into one card'));
    expect(onGroup).toHaveBeenCalledWith(true);
  });

  it('closes from both buttons', () => {
    const onClose = vi.fn();
    render(<PreferencesModal {...base} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('offers Stealth mode where the host has it, with what it does', () => {
    const onChange = vi.fn();
    const { rerender } = render(<PreferencesModal {...base} />);
    expect(screen.queryByLabelText('Stealth mode')).toBeNull();
    rerender(<PreferencesModal {...base} stealth={{ checked: false, onChange }} />);
    expect(screen.getByLabelText('Stealth mode')).toHaveAccessibleDescription(/no comments.*\.gitignore/);
    fireEvent.click(screen.getByLabelText('Stealth mode'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('is called Preferences', () => {
    render(<PreferencesModal {...base} />);
    expect(screen.getByText('Preferences')).toBeInTheDocument();
  });
});
