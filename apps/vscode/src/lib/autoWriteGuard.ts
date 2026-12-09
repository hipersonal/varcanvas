// A circuit breaker for writes nobody asked for.
//
// A live converter rewrites its set when its input moves. If that write moves the input again,
// by a route nothing else caught (converterLoops.ts finds the ones it can see), the set is
// rewritten without end. This counts the writes a converter makes on its own: too many in a
// row, close together, with nothing done by the user in between, and it says stop. The host
// pauses the converter then, so the loop ends and the user is told which one it was.
//
// Pure: the clock is passed in.

export interface AutoWriteLimits {
  /** Writes in a row that are let through. The next one trips. */
  limit:    number;
  /** Two writes further apart than this are not the same run (ms). */
  windowMs: number;
}

export const AUTO_WRITE_LIMITS: AutoWriteLimits = { limit: 3, windowMs: 10_000 };

export class AutoWriteGuard {
  private readonly _runs = new Map<string, { count: number; last: number }>();

  constructor(
    private readonly _limits: AutoWriteLimits = AUTO_WRITE_LIMITS,
    private readonly _now: () => number = Date.now,
  ) {}

  /** Count a write `id` is about to make on its own. False when it has made too many in a row. */
  allow(id: string): boolean {
    const now = this._now();
    const run = this._runs.get(id);
    const count = run && now - run.last <= this._limits.windowMs ? run.count + 1 : 1;
    this._runs.set(id, { count, last: now });
    return count <= this._limits.limit;
  }

  /** The user did something: whatever is written next follows from that, not from a loop. */
  userActed(): void { this._runs.clear(); }

  /** Forget a converter, once it has been paused or removed. */
  forget(id: string): void { this._runs.delete(id); }
}
