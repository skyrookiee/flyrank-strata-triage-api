import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';

const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_ACCOUNT = '0b6a1f3e-2c8b-4a71-9d55-6f0c2b6f9a11';
const START = 1_700_000_000_000;

describe('the rate limiter', () => {
  it('allows twenty calls in the window and refuses the twenty-first with a wait', () => {
    const limiter = new RateLimiter(20);

    for (let index = 0; index < 20; index += 1) {
      expect(limiter.consume(ACCOUNT, START).allowed).toBe(true);
    }

    const decision = limiter.consume(ACCOUNT, START);

    expect(decision.allowed).toBe(false);
    expect(decision.retryAfterMs).toBeGreaterThan(0);
  });

  it('allows a second account while the first is exhausted', () => {
    const limiter = new RateLimiter(1);
    limiter.consume(ACCOUNT, START);

    expect(limiter.consume(ACCOUNT, START).allowed).toBe(false);
    expect(limiter.consume(OTHER_ACCOUNT, START).allowed).toBe(true);
  });

  it('allows the account again once the window has slid past the oldest start', () => {
    const limiter = new RateLimiter(1);
    limiter.consume(ACCOUNT, START);

    expect(limiter.consume(ACCOUNT, START + 1_000).allowed).toBe(false);
    expect(limiter.consume(ACCOUNT, START + 60_001).allowed).toBe(true);
  });

  it('reports the wait until the oldest start leaves the window', () => {
    const limiter = new RateLimiter(1);
    limiter.consume(ACCOUNT, START);

    const decision = limiter.consume(ACCOUNT, START + 20_000);

    expect(decision.allowed).toBe(false);
    expect(decision.retryAfterMs).toBe(40_000);
  });

  it('forgets the accounts whose window holds no timestamps', () => {
    const limiter = new RateLimiter(1);
    limiter.consume(ACCOUNT, START);

    expect(limiter.trackedAccounts()).toBe(1);

    expect(limiter.consume(ACCOUNT, START + 60_001).allowed).toBe(true);
    expect(limiter.trackedAccounts()).toBe(1);

    limiter.consume(OTHER_ACCOUNT, START + 120_001);
    expect(limiter.trackedAccounts()).toBe(1);
  });

  it('counts the calls of an account separately from every other account', () => {
    const limiter = new RateLimiter(2);
    limiter.consume(ACCOUNT, START);
    limiter.consume(ACCOUNT, START);
    limiter.consume(OTHER_ACCOUNT, START);

    expect(limiter.consume(ACCOUNT, START).allowed).toBe(false);
    expect(limiter.consume(OTHER_ACCOUNT, START).allowed).toBe(true);
  });
});
