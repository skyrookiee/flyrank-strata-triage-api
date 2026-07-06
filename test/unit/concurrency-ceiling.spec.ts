import { ConcurrencyCeiling } from '../../src/capabilities/ai-triage/limits/concurrency-ceiling';

async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('the expected state was not reached');
}

describe('the concurrency ceiling', () => {
  it('keeps at most four operations in flight when five are released together', async () => {
    const ceiling = new ConcurrencyCeiling(4);
    let inFlight = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 5 }, () =>
        ceiling.run(async () => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 10));
          inFlight -= 1;
        }),
      ),
    );

    expect(peak).toBe(4);
    expect(ceiling.inFlight()).toBe(0);
  });

  it('holds the fifth operation until one of the first four is released', async () => {
    const ceiling = new ConcurrencyCeiling(4);
    const releases: (() => void)[] = [];
    let started = 0;
    let fifthStarted = false;

    const held = Array.from({ length: 4 }, () =>
      ceiling.run(() => {
        started += 1;

        return new Promise<void>((resolve) => releases.push(resolve));
      }),
    );
    const fifth = ceiling.run(() => {
      fifthStarted = true;

      return Promise.resolve();
    });

    await waitFor(() => started === 4);
    expect(fifthStarted).toBe(false);

    releases[0]?.();
    await waitFor(() => fifthStarted);
    expect(fifthStarted).toBe(true);

    for (const release of releases) {
      release();
    }
    await Promise.all([...held, fifth]);
  });

  it('releases the slot when an operation rejects', async () => {
    const ceiling = new ConcurrencyCeiling(1);

    await expect(ceiling.run(() => Promise.reject(new Error('the call failed')))).rejects.toThrow('the call failed');

    const answer = await ceiling.run(() => Promise.resolve('the next one runs'));

    expect(answer).toBe('the next one runs');
    expect(ceiling.inFlight()).toBe(0);
  });

  it('answers with the result of the work it ran', async () => {
    const ceiling = new ConcurrencyCeiling(2);

    await expect(ceiling.run(() => Promise.resolve(42))).resolves.toBe(42);
  });
});
