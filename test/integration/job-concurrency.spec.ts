import { buildJobFixture, deferred, GatedRenderer, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the bound on the jobs running at once', () => {
  let fixture: JobFixture;
  let owner: string;

  beforeAll(async () => {
    fixture = await buildJobFixture();
    owner = await fixture.account('job-concurrency@example.com');
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  it('takes no more work than the bound allows, and the rest waits', async () => {
    await fixture.drain();

    await fixture.admit(owner, 3);
    await fixture.admit(owner, 3);
    const third = await fixture.admit(owner, 3);

    const gate = deferred();
    const renderer = new GatedRenderer(gate.promise);
    const worker = fixture.workerWith({ maxConcurrency: 2, pollIntervalMs: 10 }, renderer);

    worker.onModuleInit();

    try {
      await waitFor(() => renderer.started === 2);

      expect((await fixture.jobs.findById(owner, third))?.state).toBe('pending');

      gate.release();

      await waitFor(async () => (await fixture.jobs.findById(owner, third))?.state === 'done');
    } finally {
      gate.release();
      worker.onModuleDestroy();
    }
  });

  it('holds the excess of a burst of five in the queue', async () => {
    await fixture.drain();

    const admitted = await Promise.all([
      fixture.admit(owner, 3),
      fixture.admit(owner, 3),
      fixture.admit(owner, 3),
      fixture.admit(owner, 3),
      fixture.admit(owner, 3),
    ]);

    const gate = deferred();
    const renderer = new GatedRenderer(gate.promise);
    const worker = fixture.workerWith({ maxConcurrency: 2, pollIntervalMs: 10 }, renderer);

    worker.onModuleInit();

    try {
      await waitFor(() => renderer.started === 2);

      const states = await Promise.all(admitted.map((id) => fixture.jobs.findById(owner, id)));

      expect(renderer.started).toBe(2);
      expect(states.filter((job) => job?.state === 'pending')).toHaveLength(3);

      gate.release();

      await waitFor(async () =>
        (await Promise.all(admitted.map((id) => fixture.jobs.findById(owner, id)))).every(
          (job) => job?.state === 'done',
        ),
      );
    } finally {
      gate.release();
      worker.onModuleDestroy();
    }
  });

  it('takes nothing when the bound is already reached', async () => {
    await fixture.drain();

    await fixture.admit(owner, 3);
    await fixture.admit(owner, 3);

    const gate = deferred();
    const renderer = new GatedRenderer(gate.promise);
    const worker = fixture.workerWith({ maxConcurrency: 1 }, renderer);

    const first = worker.runOnce();

    await waitFor(() => renderer.started === 1);

    expect(await worker.runOnce()).toBe(false);

    gate.release();

    expect(await first).toBe(true);
  });
});
