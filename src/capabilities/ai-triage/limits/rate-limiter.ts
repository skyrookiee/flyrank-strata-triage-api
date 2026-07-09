import { WindowCounter } from '../../service-runtime/limits/window-counter';

export interface RateDecision {
  readonly allowed: boolean;
  readonly retryAfterMs: number;
}

const WINDOW_MS = 60_000;

export class RateLimiter {
  private readonly counter = new WindowCounter(WINDOW_MS);

  constructor(private readonly limit: number) {}

  trackedAccounts(): number {
    return this.counter.trackedKeys();
  }

  consume(accountId: string, now: number): RateDecision {
    const starts = this.counter.moments(accountId, now);

    if (starts.length >= this.limit) {
      const oldest = starts[0] as number;

      return { allowed: false, retryAfterMs: Math.max(0, WINDOW_MS - (now - oldest)) };
    }

    this.counter.record(accountId, now);

    return { allowed: true, retryAfterMs: 0 };
  }
}
