import { buildJobFixture, FailingRenderer, FlakyRenderer } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the retry of a failing job', () => {
  let fixture: JobFixture;
  let owner: string;

  beforeAll(async () => {
    fixture = await buildJobFixture();
    owner = await fixture.account('job-retry@example.com');
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  async function admit(budget: number): Promise<string> {
    await fixture.drain();

    return fixture.admit(owner, budget);
  }

  it('takes a failing job again once its wait has passed', async () => {
    const id = await admit(3);
    const worker = fixture.workerWith({ backoffBaseMs: 1 }, new FailingRenderer());

    expect(await worker.runOnce()).toBe(true);

    const waiting = await fixture.jobs.findById(owner, id);

    expect(waiting?.state).toBe('pending');
    expect(waiting?.attempts).toBe(1);
    expect(waiting?.failureReason).toBeNull();

    await fixture.makeDue(id);

    expect(await worker.runOnce()).toBe(true);

    const again = await fixture.jobs.findById(owner, id);

    expect(again?.attempts).toBe(2);
    expect(again?.state).toBe('pending');
  });

  it('waits before the next attempt rather than taking the job at once', async () => {
    const id = await admit(3);
    const worker = fixture.workerWith({ backoffBaseMs: 60_000 }, new FailingRenderer());

    expect(await worker.runOnce()).toBe(true);

    const waiting = await fixture.jobs.findById(owner, id);

    expect(waiting?.state).toBe('pending');
    expect(waiting?.availableAt.getTime()).toBeGreaterThan(Date.now());
    expect(await worker.runOnce()).toBe(false);
  });

  it('ends the job failed when the attempts are spent', async () => {
    const id = await admit(2);
    const worker = fixture.workerWith({ backoffBaseMs: 1 }, new FailingRenderer());

    expect(await worker.runOnce()).toBe(true);

    await fixture.makeDue(id);

    expect(await worker.runOnce()).toBe(true);

    const failed = await fixture.jobs.findById(owner, id);

    expect(failed?.state).toBe('failed');
    expect(failed?.attempts).toBe(2);
    expect(failed?.failureReason).toBe('the document could not be drawn');
  });

  it('does not take a job whose budget is spent', async () => {
    const id = await admit(1);
    const worker = fixture.workerWith({ backoffBaseMs: 1 }, new FailingRenderer());

    expect(await worker.runOnce()).toBe(true);

    await fixture.makeDue(id);

    expect(await worker.runOnce()).toBe(false);

    const failed = await fixture.jobs.findById(owner, id);

    expect(failed?.state).toBe('failed');
    expect(failed?.attempts).toBe(1);
  });

  it('fails a job whose worker died and whose budget is spent', async () => {
    const id = await admit(1);

    const held = await fixture.jobs.lease('worker-one', 60);

    expect(held?.id).toBe(id);

    await fixture.dataSource.query(
      "UPDATE background_jobs SET lease_expires_at = now() - interval '1 second' WHERE id = $1",
      [id],
    );

    expect(await fixture.jobs.lease('worker-two', 60)).toBeNull();

    const failed = await fixture.jobs.findById(owner, id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).not.toBeNull();
  });

  it('begins a step again after it failed, and finishes the work', async () => {
    const id = await admit(3);
    const worker = fixture.workerWith({ backoffBaseMs: 1 }, new FlakyRenderer());

    expect(await worker.runOnce()).toBe(true);

    const failed = await fixture.jobs.findById(owner, id);
    const failedStep = failed?.steps.find((candidate) => candidate.name === 'draw');

    expect(failedStep?.state).toBe('failed');
    expect(failedStep?.failureReason).toBe('the document could not be drawn the first time');

    await fixture.makeDue(id);

    expect(await worker.runOnce()).toBe(true);

    const finished = await fixture.jobs.findById(owner, id);
    const step = finished?.steps.find((candidate) => candidate.name === 'draw');

    expect(finished?.state).toBe('done');
    expect(finished?.attempts).toBe(2);
    expect(step?.state).toBe('done');
    expect(step?.failureReason).toBeNull();
  });
});
