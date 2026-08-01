import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import type { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { JobNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';
import { ReadJobHandler } from '../../src/capabilities/task-management/queries/read-job.handler';
import { ReadJobQuery } from '../../src/capabilities/task-management/queries/read-job.query';
import { buildJobFixture, deferred, FailingRenderer, GatedRenderer, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

   
                            
  
                                                                              
                                                                            
                                                                               
                                                                       
  
                                                                          
                             
   

describe('the job queue', () => {
  let fixture: JobFixture;
  let dataSource: DataSource;
  let jobs: JobRepository;
  let worker: JobWorker;
  let read: ReadJobHandler;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    fixture = await buildJobFixture();

    dataSource = fixture.dataSource;
    jobs = fixture.jobs;
    worker = fixture.worker;
    read = new ReadJobHandler(jobs);

    owner = await fixture.account('job-queue@example.com');
    other = await fixture.account('job-queue-other@example.com');
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  it('accepts the work and holds it as waiting', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    expect(job.state).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(job.result).toBeNull();
    expect(job.payload).toEqual({ kind: 'usage', force: false });
  });

  it('counts the four states of the queue in one place', async () => {
    await fixture.drain();

    const before = await jobs.stateCounts();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    const after = await jobs.stateCounts();

    expect(after.pending).toBe(before.pending + 1);
    expect(after.running).toBe(before.running);
    expect(after.done).toBe(before.done);
    expect(after.failed).toBe(before.failed);
  });

  it('takes the waiting work and does it in its steps', async () => {
    await fixture.drain();

    const tasks = new TaskRepository(dataSource);
    const task = await tasks.insert({ ownerId: owner, title: 'A task', description: 'A body', now: new Date() });

    await dataSource.query(
      `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', now())`,
      [task.id],
    );

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    expect(await worker.runOnce()).toBe(true);

    const finished = await jobs.findById(owner, job.id);

    expect(finished?.state).toBe('done');
    expect(finished?.attempts).toBe(1);
    expect(finished?.steps.map((step) => step.name)).toEqual(['read', 'draw', 'record']);
    expect(finished?.steps.every((step) => step.state === 'done')).toBe(true);
    expect(finished?.result).not.toBeNull();

    const report = await fixture.reports.findById(owner, finished?.result?.reportId ?? '');

    expect(report).not.toBeNull();
    expect(report?.byteSize).toBeGreaterThan(0);
  });

  it('finds no waiting work when there is none', async () => {
    await fixture.drain();

    expect(await worker.runOnce()).toBe(false);
  });

  it('does not give the same work to two workers', async () => {
    await fixture.drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    const first = await jobs.lease('worker-one', 60);
    const second = await jobs.lease('worker-two', 60);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('takes the work again when the hold has expired', async () => {
    await fixture.drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    const held = await jobs.lease('worker-one', 60);

    expect(held).not.toBeNull();

    await dataSource.query("UPDATE background_jobs SET lease_expires_at = now() - interval '1 second' WHERE id = $1", [
      held?.id,
    ]);

    const taken = await jobs.lease('worker-two', 60);

    expect(taken?.id).toBe(held?.id);
    expect(taken?.attempts).toBe(2);
  });

  it('records why the work failed', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    await jobs.fail(job.id, 'the document could not be written');

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toBe('the document could not be written');
  });

  it('records the reason the work failed when the work itself fails', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 1);
    const failing = fixture.workerWith({}, new FailingRenderer());

    expect(await failing.runOnce()).toBe(true);

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toBe('the document could not be drawn');
    expect(failed?.steps.map((step) => step.name)).toEqual(['read', 'draw']);
    expect(failed?.steps.map((step) => step.state)).toEqual(['done', 'failed']);
    expect(failed?.steps.map((step) => step.failureReason)).toEqual([null, 'the document could not be drawn']);
  });

  it('continues a job whose step was already done', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);
    const drawn = {
      reportId: randomUUID(),
      filePath: 'a-file',
      byteSize: 12,
      day: '2026-02-02',
      generatedAt: '2026-02-02T10:00:00.000Z',
    };

    await jobs.beginStep(job.id, 2, 'draw');
    await jobs.completeStep(job.id, 2, drawn);

    const before = fixture.renderer.drawn;

    expect(await worker.runOnce()).toBe(true);

    const finished = await jobs.findById(owner, job.id);

    expect(finished?.state).toBe('done');
    expect(finished?.steps.map((step) => step.name)).toEqual(['read', 'draw', 'record']);
    expect(fixture.renderer.drawn).toBe(before);
  });

  it('refuses a job whose recorded step cannot be read', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 1);

    await jobs.beginStep(job.id, 1, 'draw');
    await jobs.completeStep(job.id, 1, { reportId: 'only-this' });

    expect(await worker.runOnce()).toBe(true);

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toContain('cannot be read');
  });

  it('does not take a second job while it is busy with the first', async () => {
    await fixture.drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    const gate = deferred();
    const busy = fixture.workerWith({}, new GatedRenderer(gate.promise));

    const first = busy.runOnce();
    const second = await busy.runOnce();

    expect(second).toBe(false);

    gate.release();

    expect(await first).toBe(true);
  });

  it('looks for work on its own until it is shut down', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);
    const looping = fixture.workerWith({ pollIntervalMs: 10 });

    looping.onModuleInit();

    try {
      await waitFor(async () => (await jobs.findById(owner, job.id))?.state === 'done');
    } finally {
      looping.onModuleDestroy();
    }

    const finished = await jobs.findById(owner, job.id);

    expect(finished?.state).toBe('done');
  });

  it('finds no work that belongs to another account', async () => {
    await fixture.drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false }, 3);

    await expect(read.execute(new ReadJobQuery(other, job.id))).rejects.toBeInstanceOf(JobNotFoundError);
  });

  it('finds no work that does not exist', async () => {
    await expect(read.execute(new ReadJobQuery(owner, '0d2f6a1c-1111-2222-3333-444455556666'))).rejects.toBeInstanceOf(
      JobNotFoundError,
    );
    await expect(read.execute(new ReadJobQuery(owner, 'not-an-identifier'))).rejects.toBeInstanceOf(JobNotFoundError);
  });
});
