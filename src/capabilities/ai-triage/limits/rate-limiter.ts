export interface RateDecision {
  readonly allowed: boolean;
  readonly retryAfterMs: number;
}

const WINDOW_MS = 60_000;

export class RateLimiter {
  private readonly limit: number;
  private readonly starts = new Map<string, number[]>();

  constructor(limit: number) {
    this.limit = limit;
  }

  trackedAccounts(): number {
    return this.starts.size;
  }

  consume(accountId: string, now: number): RateDecision {
    this.forgetExpired(now);

    const starts = this.starts.get(accountId) ?? [];

    if (starts.length >= this.limit) {
      const oldest = starts[0] as number;

      return { allowed: false, retryAfterMs: Math.max(0, WINDOW_MS - (now - oldest)) };
    }

    starts.push(now);
    this.starts.set(accountId, starts);

    return { allowed: true, retryAfterMs: 0 };
  }

  private forgetExpired(now: number): void {
    for (const [accountId, starts] of this.starts) {
      const kept = starts.filter((start) => now - start < WINDOW_MS);

      if (kept.length === 0) {
        this.starts.delete(accountId);
      } else if (kept.length !== starts.length) {
        this.starts.set(accountId, kept);
      }
    }
  }
}
