import { describe, expect, it } from 'vitest';
import { downstream, upstream, DOWN_LIMIT, type Linked } from './linkChain';

const t = (name: string, ...refs: string[]): Linked => ({ name, refs });
const map = (...ts: Linked[]) => new Map(ts.map(x => [x.name, x]));

describe('upstream', () => {
  it('follows the links, nearest first, to the token with a value of its own', () => {
    const tokens = map(t('--blue'), t('--brand', '--blue'), t('--action', '--brand'));
    expect(upstream('--action', tokens)).toEqual(['--brand', '--blue']);
  });

  it('is empty for a token that holds a value', () => {
    expect(upstream('--blue', map(t('--blue')))).toEqual([]);
  });

  it('stops where a loop closes, and at a link to nothing', () => {
    expect(upstream('--a', map(t('--a', '--b'), t('--b', '--a')))).toEqual(['--b']);
    expect(upstream('--a', map(t('--a', '--gone')))).toEqual(['--gone']);
  });
});

describe('downstream', () => {
  it('lists what depends on a token as a tree, each level one deeper', () => {
    const tokens = [t('--blue'), t('--brand', '--blue'), t('--link', '--blue'), t('--button', '--brand'), t('--hover', '--button')];
    expect(downstream('--blue', tokens).rows).toEqual([
      { name: '--brand', depth: 1 }, { name: '--button', depth: 2 }, { name: '--hover', depth: 3 }, { name: '--link', depth: 1 },
    ]);
  });

  it('lists a token reached twice once, and does not go round a loop', () => {
    const tokens = [t('--a', '--c'), t('--b', '--a'), t('--c', '--b'), t('--d', '--a', '--b')];
    expect(downstream('--a', tokens).rows.map(r => r.name)).toEqual(['--b', '--c', '--d']);
  });

  it('counts what is past the limit instead of listing it', () => {
    const tokens = [t('--root'), ...Array.from({ length: DOWN_LIMIT + 5 }, (_, i) => t(`--d${i}`, '--root'))];
    const { rows, more } = downstream('--root', tokens);
    expect(rows).toHaveLength(DOWN_LIMIT);
    expect(more).toBe(5);
  });
});
