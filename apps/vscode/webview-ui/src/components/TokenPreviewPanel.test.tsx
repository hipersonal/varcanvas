import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TokenPreviewPanel } from './TokenPreviewPanel';
import type { TokenNodeData } from './VarCanvasNode';
import type { CollectionNodeData } from './CollectionNode';

const data = (over: Partial<TokenNodeData> & { name: string }): TokenNodeData => ({
  rawValue: '#123456', refs: [], level: 0, file: 'tokens.css', ...over,
} as TokenNodeData);

const primary  = data({ name: '--token-primary', level: 1, refs: ['--color-blue-500'], rawValue: 'var(--color-blue-500)' });
const consumer = data({ name: '--button-bg', level: 2, refs: ['--token-primary'], rawValue: 'var(--token-primary)' });
const blue     = data({ name: '--color-blue-500' });

const panel = (onFocusToken?: (n: string) => void) => render(
  <TokenPreviewPanel
    token={primary} allTokens={[primary, consumer, blue]} collapsed={false}
    onToggleCollapse={() => {}} onClose={() => {}} onFocusToken={onFocusToken}
  />,
);

describe('TokenPreviewPanel — following a reference', () => {
  it('pans to a referenced token when its link is clicked', () => {
    const onFocusToken = vi.fn();
    panel(onFocusToken);
    fireEvent.click(screen.getByRole('button', { name: 'color-blue-500' }));
    expect(onFocusToken).toHaveBeenCalledWith('--color-blue-500');
  });

  it('does the same for the tokens that reference it', () => {
    const onFocusToken = vi.fn();
    panel(onFocusToken);
    fireEvent.click(screen.getByRole('button', { name: 'button-bg' }));
    expect(onFocusToken).toHaveBeenCalledWith('--button-bg');
  });

  it('says what the link does', () => {
    panel(() => {});
    expect(screen.getByRole('button', { name: 'color-blue-500' })).toHaveAttribute('title', 'Show color-blue-500 on the canvas');
  });

  it('leaves the references as plain labels where nothing can follow them', () => {
    panel();
    expect(screen.queryByRole('button', { name: 'color-blue-500' })).toBeNull();
    expect(document.querySelector('#ta-preview-ref-color-blue-500')).toHaveTextContent('color-blue-500');
  });
});

describe('TokenPreviewPanel — source location', () => {
  it('shows the declaration line and opens the editor at it', () => {
    const onFileOpen = vi.fn();
    render(
      <TokenPreviewPanel
        token={{ ...primary, line: 12 }} allTokens={[primary]} collapsed={false}
        onToggleCollapse={() => {}} onClose={() => {}} onFileOpen={onFileOpen}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'tokens.css:12' }));
    expect(onFileOpen).toHaveBeenCalledWith('tokens.css', 12);
  });

  it('opens the file without a line when none is known', () => {
    const onFileOpen = vi.fn();
    render(
      <TokenPreviewPanel
        token={primary} allTokens={[primary]} collapsed={false}
        onToggleCollapse={() => {}} onClose={() => {}} onFileOpen={onFileOpen}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'tokens.css' }));
    expect(onFileOpen).toHaveBeenCalledWith('tokens.css', undefined);
  });
});

describe('TokenPreviewPanel — a set member\'s actions', () => {
  const step = (s: string) => data({ name: `--brand-${s}` });
  const set = {
    id: '--brand', prefix: '--brand', label: 'brand', tokens: [step('100'), step('500')], type: 'color',
    level: 0, file: 'tokens.css', resolvedColors: ['#eef', '#00f'],
  } as unknown as CollectionNodeData;
  const open = (props: Partial<React.ComponentProps<typeof TokenPreviewPanel>> = {}) => render(
    <TokenPreviewPanel collection={set} allTokens={[]} collapsed={false} onToggleCollapse={() => {}} onClose={() => {}} {...props} />,
  );

  it('deletes or unlinks the member of the row, from the set shown', () => {
    const onDeleteMember = vi.fn();
    const onUnlinkMember = vi.fn();
    open({ onDeleteMember, onUnlinkMember });
    fireEvent.click(screen.getByRole('button', { name: 'Delete --brand-500' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unlink --brand-100' }));
    expect(onDeleteMember).toHaveBeenCalledWith('--brand-500', '--brand');
    expect(onUnlinkMember).toHaveBeenCalledWith('--brand-100', '--brand');
  });

  it('says what each does before it is pressed', () => {
    open({ onDeleteMember: () => {}, onUnlinkMember: () => {} });
    expect(screen.getByRole('button', { name: 'Delete --brand-500' })).toHaveAttribute('title', expect.stringContaining('keep its value'));
  });

  it('has no buttons where the member cannot be changed (a JSON project)', () => {
    open();
    expect(screen.queryByRole('button', { name: /Delete --brand/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Unlink --brand/ })).toBeNull();
  });
});

describe('TokenPreviewPanel — where there are no files (the Figma plugin)', () => {
  const figma = (onFocusToken?: (n: string) => void) => render(
    <TokenPreviewPanel
      token={{ ...primary, displayName: 'Semantic/token-primary' }} allTokens={[primary, consumer, blue]} collapsed={false}
      onToggleCollapse={() => {}} onClose={() => {}} onFocusToken={onFocusToken} showSource={false} linkChain
    />,
  );

  it('has no File section', () => {
    figma();
    expect(screen.queryByText('File')).toBeNull();
    expect(document.getElementById('ta-preview-token-file')).toBeNull();
  });

  it('shows the link chain in place of the References and Referenced by pills', () => {
    figma();
    expect(screen.getByRole('list', { name: 'Link chain' })).toBeInTheDocument();
    expect(screen.queryByText('References')).toBeNull();
    expect(screen.queryByText('Referenced by')).toBeNull();
  });

  it('names the token by the path it is given', () => {
    figma();
    expect(screen.getAllByText('Semantic/token-primary').length).toBeGreaterThan(0);
  });

  it('pans to a step of the chain, as the pills did', () => {
    const onFocusToken = vi.fn();
    figma(onFocusToken);
    fireEvent.click(screen.getByText('button-bg').closest('button')!);
    expect(onFocusToken).toHaveBeenCalledWith('--button-bg');
  });

  it('is as it was where nothing asks otherwise: a File section and the pills', () => {
    panel();
    expect(screen.getByText('File')).toBeInTheDocument();
    expect(screen.getByText('References')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Link chain' })).toBeNull();
  });
});
