import { describe, it, expect } from 'vitest';
import { canJoin, connectorHierarchy, isSetInput, pairSetMembers } from './connectionRules';

const setEnd    = (handleId: 'source' | 'target') => ({ nodeType: 'collectionNode', handleId });
const memberEnd = (name: string)                  => ({ nodeType: 'collectionNode', handleId: name });
const tokenEnd  = (handleId: 'source' | 'target') => ({ nodeType: 'varCanvasNode', handleId });

describe('connectorHierarchy', () => {
  it('calls a set card\'s own connectors Set, and its members\' Single', () => {
    expect(connectorHierarchy(setEnd('source'))).toBe('set');
    expect(connectorHierarchy(setEnd('target'))).toBe('set');
    expect(connectorHierarchy(memberEnd('--blue-500'))).toBe('single');
  });

  it('calls a lone token Single and a converter Set', () => {
    expect(connectorHierarchy(tokenEnd('source'))).toBe('single');
    expect(connectorHierarchy({ nodeType: 'converterNode', handleId: 'target' })).toBe('set');
  });
});

describe('canJoin', () => {
  it('joins set to set, and single to single', () => {
    expect(canJoin(setEnd('source'), setEnd('target'))).toBe(true);
    expect(canJoin(tokenEnd('source'), tokenEnd('target'))).toBe(true);
    expect(canJoin(tokenEnd('source'), memberEnd('--blue-500'))).toBe(true);
    expect(canJoin(memberEnd('--blue-500'), tokenEnd('target'))).toBe(true);
    expect(canJoin(memberEnd('--blue-500'), memberEnd('--red-500'))).toBe(true);
  });

  it('never joins a set to a single, except a token feeding a set\'s input', () => {
    expect(canJoin(setEnd('source'), tokenEnd('target'))).toBe(false);
    expect(canJoin(setEnd('source'), memberEnd('--blue-500'))).toBe(false);
    // The set's own output takes nothing from a token.
    expect(canJoin(tokenEnd('source'), setEnd('source'))).toBe(false);
    expect(canJoin(memberEnd('--blue-500'), setEnd('source'))).toBe(false);
  });

  describe('a seed (VAR-33)', () => {
    it('joins a token\'s connector to a set\'s input, and only to the input', () => {
      expect(canJoin(tokenEnd('source'), setEnd('target'))).toBe(true);
      expect(canJoin(memberEnd('--blue-500'), setEnd('target'))).toBe(true);
    });

    it('is recognised as a set\'s input', () => {
      expect(isSetInput(setEnd('target'))).toBe(true);
      expect(isSetInput(setEnd('source'))).toBe(false);
      expect(isSetInput(memberEnd('--blue-500'))).toBe(false);
      expect(isSetInput({ nodeType: 'converterNode', handleId: 'target' })).toBe(false);
    });
  });

  describe('a converter', () => {
    const into = { nodeType: 'converterNode', handleId: 'target' };
    const out  = { nodeType: 'converterNode', handleId: 'source' };

    it('takes a set\'s diamond on either side, which attaches that end', () => {
      expect(canJoin(setEnd('source'), into)).toBe(true);
      expect(canJoin(out, setEnd('target'))).toBe(true);
    });

    it('takes nothing else: not a token, not a member of a set, not another converter', () => {
      expect(canJoin(tokenEnd('source'), into)).toBe(false);
      expect(canJoin(memberEnd('--blue-500'), into)).toBe(false);
      expect(canJoin(out, tokenEnd('target'))).toBe(false);
      expect(canJoin(out, memberEnd('--blue-500'))).toBe(false);
      expect(canJoin(out, into)).toBe(false);
    });
  });
});

describe('pairSetMembers', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);

  it('pairs equal sets one to one', () => {
    expect(pairSetMembers(names(3), names(3)).map(p => [p.from, p.to])).toEqual([['m0', 'm0'], ['m1', 'm1'], ['m2', 'm2']]);
  });

  it('feeds the first of the target when the target is longer', () => {
    const pairs = pairSetMembers(names(5), names(10));
    expect(pairs).toHaveLength(5);
    expect(pairs.at(-1)).toEqual({ from: 'm4', to: 'm4' });
  });

  it('reads the first of the source when the source is longer', () => {
    const pairs = pairSetMembers(names(10), names(5));
    expect(pairs).toHaveLength(5);
    expect(pairs.at(-1)).toEqual({ from: 'm4', to: 'm4' });
  });

  it('pairs nothing with an empty set', () => {
    expect(pairSetMembers([], names(3))).toEqual([]);
  });
});
