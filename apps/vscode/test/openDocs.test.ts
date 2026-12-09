import { describe, it, expect } from 'vitest';
import { unsavedText, type OpenDoc } from '../src/lib/openDocs';

const doc = (fsPath: string, text: string, isDirty: boolean): OpenDoc =>
  ({ uri: { fsPath }, isDirty, getText: () => text });

describe('unsavedText (VAR-182)', () => {
  it('returns the buffer of an open file with unsaved changes', () => {
    const docs = [doc('/ws/tokens.css', ':root { --new: red; }', true)];
    expect(unsavedText(docs, '/ws/tokens.css')).toBe(':root { --new: red; }');
  });

  it('leaves a saved file to be read from disk', () => {
    expect(unsavedText([doc('/ws/tokens.css', 'x', false)], '/ws/tokens.css')).toBeUndefined();
  });

  it('ignores other files, and matches paths that only differ in form', () => {
    const docs = [doc('/ws/card.css', 'card', true), doc('/ws/tokens/../tokens.css', 'tokens', true)];
    expect(unsavedText(docs, '/ws/button.css')).toBeUndefined();
    expect(unsavedText(docs, '/ws/tokens.css')).toBe('tokens');
  });
});
