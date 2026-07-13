import type { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import { buildJobFixture, GatedRenderer, deferred, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the work across a restart', () => {
  let fixture: JobFixture;

  beforeAll(async () => {
    fixture = await buildJobFixture();
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  it('finishes the work when the service starts again', async () => {
    await fixture.drain();

    const owner = await fixture.account('restart@example.com');
    const id = await fixture.admit(owner, 3);

    const gate = deferred();
    const stopped = new GatedRenderer(gate.promise);
    const service = fixture.workerWith({ leaseSeconds: 1 }, stopped);

    void service.runOnce();
    await waitFor(() => stopped.started === 1);

    service.onModuleDestroy();

    const started = fixture.workerWith({ leaseSeconds: 30 });

    expect(await started.runOnce()).toBe(false);

    expect(await takeWhenTheLeaseHasRunOut(started)).toBe(true);

    const finished = await fixture.jobs.findById(owner, id);

    expect(finished?.state).toBe('done');
    expect(finished?.attempts).toBe(2);
    expect(finished?.steps.map((step) => step.name)).toEqual(['read', 'draw', 'record']);
    expect(finished?.steps.map((step) => step.state)).toEqual(['done', 'done', 'done']);
    expect(fixture.reads()).toBe(1);
  });
});

async function takeWhenTheLeaseHasRunOut(worker: JobWorker): Promise<boolean> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await worker.runOnce()) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error('the work was still held after the lease had run out');
}
