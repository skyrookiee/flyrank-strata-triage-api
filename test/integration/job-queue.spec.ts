import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { DeterministicReportRenderer } from '../../src/capabilities/task-management/reporting/deterministic-report-renderer';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import type { ReportData } from '../../src/capabilities/task-management/reporting/report-data';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { JobNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';
import { ReadJobHandler } from '../../src/capabilities/task-management/queries/read-job.handler';
import { ReadJobQuery } from '../../src/capabilities/task-management/queries/read-job.query';
import { buildTestDataSource } from '../support/database';

   
                            
  
                                                                              
                                                                            
                                                                               
                                                                       
  
                                                                          
                             
   

class CountingRenderer implements ReportRenderer {
  drawn = 0;

  async render(report: ReportData): Promise<Buffer> {
    this.drawn += 1;

    return new DeterministicReportRenderer().render(report);
  }
}

class FailingRenderer implements ReportRenderer {
  render(): Promise<Buffer> {
    return Promise.reject(new Error('the document could not be drawn'));
  }
}

class GatedRenderer implements ReportRenderer {
  constructor(private readonly gate: Promise<void>) {}

  async render(): Promise<Buffer> {
    await this.gate;

    return Buffer.from('%PDF-1.4 gated');
  }
}

function deferred(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = () => resolve();
  });

  return { promise, release };
}

describe('the job queue', () => {
  let dataSource: DataSource;
  let jobs: JobRepository;
  let reports: ReportRepository;
  let worker: JobWorker;
  let renderer: CountingRenderer;
  let read: ReadJobHandler;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();

    jobs = new JobRepository(dataSource);
    reports = new ReportRepository(dataSource);
    renderer = new CountingRenderer();

    worker = new JobWorker(jobs, makerWith(renderer), loadConfiguration());
    read = new ReadJobHandler(jobs);

    owner = await anAccount('job-queue@example.com');
    other = await anAccount('job-queue-other@example.com');
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  function makerWith(reportRenderer: ReportRenderer): ReportMaker {
    return new ReportMaker(
      new ReportAggregateRepository(dataSource),
      new ReportFileStore(loadConfiguration()),
      reports,
      reportRenderer,
    );
  }

  async function drain(): Promise<void> {
    while (await worker.runOnce()) {
                                                                           
    }
  }

  async function waitFor(condition: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (await condition()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    throw new Error('the work was still waiting after the suite waited for it');
  }

  it('accepts the work and holds it as waiting', async () => {
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    expect(job.state).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(job.result).toBeNull();
    expect(job.payload).toEqual({ kind: 'usage', force: false });
  });

  it('takes the waiting work and does it in its steps', async () => {
    await drain();

    const tasks = new TaskRepository(dataSource);
    const task = await tasks.insert({ ownerId: owner, title: 'A task', description: 'A body', now: new Date() });

    await dataSource.query(
      `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', now())`,
      [task.id],
    );

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    expect(await worker.runOnce()).toBe(true);

    const finished = await jobs.findById(owner, job.id);

    expect(finished?.state).toBe('done');
    expect(finished?.attempts).toBe(1);
    expect(finished?.steps.map((step) => step.name)).toEqual(['draw', 'record']);
    expect(finished?.steps.every((step) => step.state === 'done')).toBe(true);
    expect(finished?.result).not.toBeNull();

    const report = await reports.findById(owner, finished?.result?.reportId ?? '');

    expect(report).not.toBeNull();
    expect(report?.byteSize).toBeGreaterThan(0);
  });

  it('finds no waiting work when there is none', async () => {
    await drain();

    expect(await worker.runOnce()).toBe(false);
  });

  it('does not give the same work to two workers', async () => {
    await drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    const first = await jobs.lease('worker-one', 60);
    const second = await jobs.lease('worker-two', 60);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('takes the work again when the hold has expired', async () => {
    await drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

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
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    await jobs.fail(job.id, 'the document could not be written');

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toBe('the document could not be written');
  });

  it('records the reason the work failed when the work itself fails', async () => {
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });
    const failing = new JobWorker(jobs, makerWith(new FailingRenderer()), loadConfiguration());

    expect(await failing.runOnce()).toBe(true);

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toBe('the document could not be drawn');
    expect(failed?.steps.map((step) => step.state)).toEqual(['failed']);
  });

  it('continues a job whose step was already done', async () => {
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });
    const drawn = {
      reportId: randomUUID(),
      filePath: 'a-file',
      byteSize: 12,
      day: '2026-02-02',
      generatedAt: '2026-02-02T10:00:00.000Z',
    };

    await jobs.beginStep(job.id, 1, 'draw');
    await jobs.completeStep(job.id, 1, drawn);

    const before = renderer.drawn;

    expect(await worker.runOnce()).toBe(true);

    const finished = await jobs.findById(owner, job.id);

    expect(finished?.state).toBe('done');
    expect(finished?.steps.map((step) => step.name)).toEqual(['draw', 'record']);
    expect(renderer.drawn).toBe(before);
  });

  it('refuses a job whose recorded step cannot be read', async () => {
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    await jobs.beginStep(job.id, 1, 'draw');
    await jobs.completeStep(job.id, 1, { reportId: 'only-this' });

    expect(await worker.runOnce()).toBe(true);

    const failed = await jobs.findById(owner, job.id);

    expect(failed?.state).toBe('failed');
    expect(failed?.failureReason).toContain('cannot be read');
  });

  it('does not take a second job while it is busy with the first', async () => {
    await drain();

    await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    const gate = deferred();
    const busy = new JobWorker(jobs, makerWith(new GatedRenderer(gate.promise)), loadConfiguration());

    const first = busy.runOnce();
    const second = await busy.runOnce();

    expect(second).toBe(false);

    gate.release();

    expect(await first).toBe(true);
  });

  it('looks for work on its own until it is shut down', async () => {
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });
    const configuration = loadConfiguration();
    const looping = new JobWorker(jobs, makerWith(renderer), {
      ...configuration,
      jobs: { ...configuration.jobs, pollIntervalMs: 10 },
    });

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
    await drain();

    const job = await jobs.enqueue(owner, 'report', { kind: 'usage', force: false });

    await expect(read.execute(new ReadJobQuery(other, job.id))).rejects.toBeInstanceOf(JobNotFoundError);
  });

  it('finds no work that does not exist', async () => {
    await expect(read.execute(new ReadJobQuery(owner, '0d2f6a1c-1111-2222-3333-444455556666'))).rejects.toBeInstanceOf(
      JobNotFoundError,
    );
    await expect(read.execute(new ReadJobQuery(owner, 'not-an-identifier'))).rejects.toBeInstanceOf(JobNotFoundError);
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return (rows[0] as { id: string }).id;
  }
});
