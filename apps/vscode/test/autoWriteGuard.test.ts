import { describe, it, expect } from 'vitest';
import { AutoWriteGuard } from '../src/lib/autoWriteGuard';

describe('AutoWriteGuard', () => {
  const clock = () => { let t = 0; return { now: () => t, step: (ms: number) => { t += ms; } }; };

  it('lets a few writes through, then stops a converter that keeps rewriting on its own', () => {
    const c = clock();
    const guard = new AutoWriteGuard({ limit: 3, windowMs: 10_000 }, c.now);
    expect([1, 2, 3].map(() => { c.step(100); return guard.allow('g1'); })).toEqual([true, true, true]);
    c.step(100);
    expect(guard.allow('g1')).toBe(false);
  });

  it('counts each converter on its own', () => {
    const guard = new AutoWriteGuard({ limit: 1, windowMs: 10_000 }, () => 0);
    expect(guard.allow('a')).toBe(true);
    expect(guard.allow('b')).toBe(true);
    expect(guard.allow('a')).toBe(false);
  });

  it('starts again after a quiet spell, or once the user does something', () => {
    const c = clock();
    const guard = new AutoWriteGuard({ limit: 1, windowMs: 1000 }, c.now);
    guard.allow('g1');
    c.step(2000);
    expect(guard.allow('g1')).toBe(true);
    guard.userActed();
    expect(guard.allow('g1')).toBe(true);
  });
});
