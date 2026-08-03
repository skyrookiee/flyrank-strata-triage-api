import { AttemptLimiter } from '../../src/capabilities/auth/limits/attempt-limiter';

const ADDRESS = 'ada@example.com';
const OTHER_ADDRESS = 'grace@example.com';
const START = 1_700_000_000_000;
const WINDOW_MS = 900_000;

describe('the attempt limiter', () => {
  it('refuses the address once it has failed the allowed number of times', () => {
    const limiter = new AttemptLimiter(5, WINDOW_MS);

    for (let index = 0; index < 5; index += 1) {
      limiter.recordFailure(ADDRESS, START);
    }

    expect(limiter.check(ADDRESS, START).allowed).toBe(false);
  });

  it('allows the address while it has failed fewer times than the limit', () => {
    const limiter = new AttemptLimiter(5, WINDOW_MS);

    for (let index = 0; index < 4; index += 1) {
      limiter.recordFailure(ADDRESS, START);
    }

    expect(limiter.check(ADDRESS, START).allowed).toBe(true);
  });

  it('reports the wait until the oldest failure leaves the window', () => {
    const limiter = new AttemptLimiter(1, WINDOW_MS);

    limiter.recordFailure(ADDRESS, START);

    const decision = limiter.check(ADDRESS, START + 20_000);

    expect(decision.allowed).toBe(false);
    expect(decision.retryAfterMs).toBe(WINDOW_MS - 20_000);
  });

  it('counts the addresses separately from one another', () => {
    const limiter = new AttemptLimiter(1, WINDOW_MS);

    limiter.recordFailure(ADDRESS, START);

    expect(limiter.check(ADDRESS, START).allowed).toBe(false);
    expect(limiter.check(OTHER_ADDRESS, START).allowed).toBe(true);
  });

  it('allows the address again once the window has slid past the oldest failure', () => {
    const limiter = new AttemptLimiter(1, WINDOW_MS);

    limiter.recordFailure(ADDRESS, START);

    expect(limiter.check(ADDRESS, START + WINDOW_MS + 1).allowed).toBe(true);
  });

  it('forgets the failures of an address that succeeded', () => {
    const limiter = new AttemptLimiter(1, WINDOW_MS);

    limiter.recordFailure(ADDRESS, START);
    limiter.clear(ADDRESS);

    expect(limiter.check(ADDRESS, START).allowed).toBe(true);
    expect(limiter.trackedAddresses()).toBe(0);
  });

  it('counts the failures from one IP across the addresses it tries', () => {
    const limiter = new AttemptLimiter(5, WINDOW_MS, 2);

    limiter.recordFailure(ADDRESS, START, '10.0.0.1');
    limiter.recordFailure(OTHER_ADDRESS, START, '10.0.0.1');

    expect(limiter.check('third@example.com', START, '10.0.0.1').allowed).toBe(false);
    expect(limiter.check('third@example.com', START, '10.0.0.2').allowed).toBe(true);
    expect(limiter.trackedIps()).toBe(1);
  });

  it('keeps the IP failures when one address succeeds', () => {
    const limiter = new AttemptLimiter(5, WINDOW_MS, 2);

    limiter.recordFailure(ADDRESS, START, '10.0.0.1');
    limiter.recordFailure(ADDRESS, START + 1, '10.0.0.1');
    limiter.clear(ADDRESS);

    expect(limiter.check(OTHER_ADDRESS, START + 2, '10.0.0.1').allowed).toBe(false);
  });

  it('bounds both maps when callers invent addresses and IPs', () => {
    const limiter = new AttemptLimiter(5, WINDOW_MS, 5, 2);

    limiter.recordFailure('one@example.com', START, '10.0.0.1');
    limiter.recordFailure('two@example.com', START, '10.0.0.2');
    limiter.recordFailure('three@example.com', START, '10.0.0.3');

    expect(limiter.trackedAddresses()).toBe(2);
    expect(limiter.trackedIps()).toBe(2);
  });
});
