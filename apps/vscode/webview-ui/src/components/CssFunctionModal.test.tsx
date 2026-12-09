import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CssFunctionModal } from './CssFunctionModal';

function setup(taken: string[] = []) {
  const onCreate = vi.fn();
  const onClose = vi.fn();
  render(<CssFunctionModal open onClose={onClose} taken={new Set(taken)} onCreate={onCreate} />);
  return { onCreate, onClose };
}
const value = () => screen.getByTestId('css-function-value').textContent;
const pickFn = (name: string) => userEvent.click(within(screen.getByRole('group', { name: 'Function' })).getByRole('button', { name }));
const create = () => screen.getByRole('button', { name: 'Create' });

describe('CssFunctionModal', () => {
  it('starts as a clamp, with a value to show for it', () => {
    setup();
    expect(value()).toBe('clamp(1rem, 2.5vw, 2rem)');
    expect(screen.getByLabelText('minimum value')).toHaveValue('1rem');
  });

  it('cannot create until the token has a name', async () => {
    const { onCreate } = setup();
    expect(create()).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Name'), 'fluid space');
    expect(create()).toBeEnabled();
    await userEvent.click(create());
    expect(onCreate).toHaveBeenCalledWith({ name: '--fluid-space', value: 'clamp(1rem, 2.5vw, 2rem)' });
  });

  it('writes the function as the arguments are edited', async () => {
    setup();
    const preferred = screen.getByLabelText('preferred value');
    await userEvent.clear(preferred);
    await userEvent.type(preferred, 'var(--fluid)');
    expect(value()).toBe('clamp(1rem, var(--fluid), 2rem)');
  });

  it('switches function, starting that function over', async () => {
    setup();
    await pickFn('min()');
    expect(value()).toBe('min(100%, 960px)');
    await pickFn('calc()');
    expect(value()).toBe('calc(100% - 16px)');
  });

  it('chooses the operator of a calc between its operands', async () => {
    setup();
    await pickFn('calc()');
    await userEvent.click(within(screen.getByRole('group', { name: 'Operator after operand 1' })).getByRole('button', { name: '×' }));
    expect(value()).toBe('calc(100% * 16px)');
  });

  it('adds and removes arguments within what the function takes', async () => {
    setup();
    expect(screen.getByRole('button', { name: 'Add argument' })).toBeDisabled();    // clamp is always three
    await pickFn('max()');
    await userEvent.click(screen.getByRole('button', { name: 'Add argument' }));
    expect(value()).toBe('max(16px, 1vw, 0px)');
    await userEvent.click(screen.getByRole('button', { name: 'Remove last argument' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove last argument' }));
    expect(value()).toBe('max(16px, 1vw)');
    expect(screen.getByRole('button', { name: 'Remove last argument' })).toBeDisabled();
  });

  it('keeps the operators in step as calc operands come and go', async () => {
    setup();
    await pickFn('calc()');
    await userEvent.click(screen.getByRole('button', { name: 'Add argument' }));
    expect(value()).toBe('calc(100% - 16px + 0px)');
    await userEvent.click(screen.getByRole('button', { name: 'Remove last argument' }));
    expect(value()).toBe('calc(100% - 16px)');
  });

  it('stops an argument that is empty, and says so', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Name'), 'x');
    await userEvent.clear(screen.getByLabelText('minimum value'));
    expect(create()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('cannot be empty');
  });

  it('stops a name that is already taken', async () => {
    setup(['--fluid-space']);
    await userEvent.type(screen.getByLabelText('Name'), 'fluid-space');
    expect(create()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('--fluid-space already exists.');
  });
});
