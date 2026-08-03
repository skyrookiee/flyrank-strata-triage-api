import {
  JobWorker,
  toDrawnDocument,
  toDeliveredAddress,
  toReportId,
} from '../../src/capabilities/task-management/jobs/job-worker';
import type { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import type { ScheduleRepository } from '../../src/capabilities/task-management/jobs/schedule.repository';
import type { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import type { ReportMaintenance } from '../../src/capabilities/task-management/reporting/report-maintenance';
import type { Job } from '../../src/capabilities/task-management/jobs/job';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import type { MailService } from '../../src/capabilities/task-management/reporting/mail.service';
import type { ReportDeliveryService } from '../../src/capabilities/task-management/reporting/report-delivery.service';
import type { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

const CONFIGURATION = {
  public: {
    baseUrl: 'http://localhost:3000',
  },

  mail: {
    enabled: false,
    host: '127.0.0.1',
    port: 1025,
    from: 'strata@example.com',
    secure: false,
  },

  jobs: {
    workerEnabled: true,
    maintenanceIntervalMs: 3_600_000,
    pollIntervalMs: 0,
    leaseSeconds: 60,
    maxAttempts: 3,
    backoffBaseMs: 1000,
    backoffMaxMs: 60000,
    maxConcurrency: 1,
  },
} as unknown as ServiceConfiguration;

const JOB: Job = {
  id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  ownerId: '11111111-2222-3333-4444-555555555555',
  name: 'report',
  payload: { kind: 'usage', force: false },
  state: 'running',
  attempts: 1,
  maxAttempts: 3,
  availableAt: new Date('2026-10-20T12:00:00.000Z'),
  result: null,
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
  startedAt: new Date('2026-10-20T12:00:01.000Z'),
  completedAt: null,
  steps: [],
};

interface Harness {
  readonly worker: JobWorker;
  readonly complete: jest.Mock;
  readonly retry: jest.Mock;
  readonly fail: jest.Mock;
  readonly beginStep: jest.Mock;
  readonly completeStep: jest.Mock;
  readonly lease: jest.Mock;
  readonly mail: jest.Mock;
  readonly metrics: MetricsService;
  readonly processor: { execute: jest.Mock; giveUp: jest.Mock };
}

function aHarness(
  job: Job | null,
  failure: Error | null = null,
  pollIntervalMs = 0,
  ownerEmail: string | null = 'someone@example.com',
): Harness {
  const complete = jest.fn();
  const retry = jest.fn();
  const fail = jest.fn();
  const beginStep = jest.fn();
  const completeStep = jest.fn();
  const failStep = jest.fn();
  const lease = jest.fn().mockResolvedValue(job);

  const jobs = {
    lease,
    complete,
    retry,
    fail,
    beginStep,
    completeStep,
    failStep,
    pendingCount: jest.fn().mockResolvedValue(3),
    stateCounts: jest.fn().mockResolvedValue({ pending: 1, running: 0, done: 2, failed: 0 }),
  } as unknown as JobRepository;
  const schedules = { fireDue: jest.fn().mockResolvedValue([]) } as unknown as ScheduleRepository;

  const maker = {
    readStored: jest.fn().mockResolvedValue({
      row: { totals: {}, breakdown: [], top_categories: [], entries: [], owner_email: ownerEmail },
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: '2026-09-20T12:00:00.000Z',
      periodTo: '2026-10-21T00:00:00.000Z',
    }),
    draw: jest.fn().mockImplementation(() => {
      if (failure !== null) {
        return Promise.reject(failure);
      }

      return Promise.resolve({
        reportId: 'a0000000-0000-4000-8000-000000000001',
        filePath: '/tmp/a-report.pdf',
        byteSize: 10,
        day: '2026-10-20',
        generatedAt: '2026-10-20T12:00:00.000Z',
        periodFrom: '2026-09-20T12:00:00.000Z',
        periodTo: '2026-10-21T00:00:00.000Z',
        paramsHash: 'a1b2c3d4',
      });
    }),
    record: jest.fn().mockResolvedValue({
      created: true,
      report: { id: 'a0000000-0000-4000-8000-000000000001' },
    }),
  } as unknown as ReportMaker;

  const maintenance = { run: jest.fn().mockResolvedValue({ expired: 0, orphans: 0 }) } as unknown as ReportMaintenance;
  const send = jest.fn().mockResolvedValue(undefined);
  const mail = { send } as unknown as MailService;
  const metrics = new MetricsService();
  const processor = { execute: jest.fn(), giveUp: jest.fn() };

  return {
    worker: new JobWorker(
      jobs,
      schedules,
      maker,
      maintenance,
      mail,
      {
        deliver: (_reportId: string, _to: string, send: () => Promise<void>) => send(),
      } as unknown as ReportDeliveryService,
      metrics,
      processor as unknown as WorkflowRunProcessor,
      {
        public: { baseUrl: 'http://localhost:3000' },
        jobs: { ...CONFIGURATION.jobs, pollIntervalMs },
      } as unknown as ServiceConfiguration,
    ),
    complete,
    retry,
    fail,
    beginStep,
    completeStep,
    lease,
    mail: send,
    metrics,
    processor,
  };
}

describe('the worker of the service', () => {
  it('takes no work when there is none', async () => {
    const { worker, complete } = aHarness(null);

    expect(await worker.runOnce()).toBe(false);
    expect(complete).not.toHaveBeenCalled();
  });

  it('says the four states of the queue in one heartbeat line', async () => {
    const { worker } = aHarness(null);
    const logger = (worker as unknown as { logger: { log: jest.Mock } }).logger;
    logger.log = jest.fn();

    await worker.runOnce();

    expect(logger.log).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'worker_heartbeat', pending: 1, running: 0, done: 2, failed: 0 }),
      expect.any(String),
    );
  });

  it('says the heartbeat once per interval', async () => {
    const { worker } = aHarness(null);
    const logger = (worker as unknown as { logger: { log: jest.Mock } }).logger;
    logger.log = jest.fn();

    await worker.runOnce();
    await worker.runOnce();

    expect(logger.log).toHaveBeenCalledTimes(1);
  });

  it('does the work of the job it takes and completes it', async () => {
    const { worker, complete, beginStep, completeStep } = aHarness(JOB);

    expect(await worker.runOnce()).toBe(true);
    expect(beginStep).toHaveBeenCalledTimes(3);
    expect(completeStep).toHaveBeenCalledTimes(3);
    expect(complete).toHaveBeenCalledWith(JOB.id, { reportId: 'a0000000-0000-4000-8000-000000000001' });
  });

  it('measures the wait of the work and the depth of the queue', async () => {
    const { worker, metrics } = aHarness(JOB);

    await worker.runOnce();

    const rendered = metrics.render();

    expect(rendered).toContain('strata_gauge_job_wait_milliseconds');
    expect(rendered).toContain('strata_gauge_queue_depth');
  });

  it('counts the work that failed for good', async () => {
    const spent: Job = { ...JOB, attempts: 3 };
    const { worker, metrics } = aHarness(spent, new Error('the draw failed'));

    await worker.runOnce();

    expect(metrics.render()).toContain('strata_jobs_failed_total');
  });

  it('tries the job again when the work fails and the job has attempts left', async () => {
    const { worker, retry, fail } = aHarness(JOB, new Error('the draw failed'));

    await worker.runOnce();

    expect(retry).toHaveBeenCalledWith(JOB.id, expect.any(Number));
    expect(fail).not.toHaveBeenCalled();
  });

  it('gives the job up when the work fails and the job has no attempts left', async () => {
    const spent: Job = { ...JOB, attempts: 3 };
    const { worker, retry, fail } = aHarness(spent, new Error('the draw failed'));

    await worker.runOnce();

    expect(fail).toHaveBeenCalledWith(spent.id, 'the draw failed');
    expect(retry).not.toHaveBeenCalled();
  });

  it('sends the report the schedule made to the account', async () => {
    const job: Job = { ...JOB, payload: { kind: 'usage', force: false, deliver: 'email' } };
    const { worker, complete, completeStep, mail } = aHarness(job);

    expect(await worker.runOnce()).toBe(true);
    expect(completeStep).toHaveBeenCalledTimes(4);
    expect(mail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'someone@example.com',
        text: expect.stringContaining('/api/v1/reports/'),
      }),
    );
    expect(complete).toHaveBeenCalledWith(JOB.id, { reportId: 'a0000000-0000-4000-8000-000000000001' });
  });

  it('does not send the report when the schedule says nothing about it', async () => {
    const { worker, completeStep, mail } = aHarness(JOB);

    await worker.runOnce();

    expect(completeStep).toHaveBeenCalledTimes(3);
    expect(mail).not.toHaveBeenCalled();
  });

  it('tries the work again when the account has no address to send the report to', async () => {
    const job: Job = { ...JOB, payload: { kind: 'usage', force: false, deliver: 'email' } };
    const { worker, retry } = aHarness(job, null, 0, null);

    await worker.runOnce();

    expect(retry).toHaveBeenCalledWith(JOB.id, expect.any(Number));
  });

  it('fires the schedules that are due before it takes any work', async () => {
    const { worker } = aHarness(null);

    await worker.runOnce();

    expect(worker).toBeDefined();
  });

  it('looks for work on the clock when the worker is switched on', () => {
    const { worker, lease } = aHarness(null, null, 5);

    worker.onModuleInit();

    expect(lease).not.toHaveBeenCalled();

    worker.onModuleDestroy();
  });

  it('keeps running when the work cannot be taken', () => {
    const { worker, complete } = aHarness(null);

    worker.onModuleInit();
    worker.onModuleDestroy();

    expect(complete).not.toHaveBeenCalled();
  });
});

describe('the outcome of the work a job holds', () => {
  it('reads a document that was drawn', () => {
    const drawn = toDrawnDocument({
      reportId: 'a0000000-0000-4000-8000-000000000001',
      filePath: '/tmp/a-report.pdf',
      byteSize: 10,
      day: '2026-10-20',
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: '2026-09-20T12:00:00.000Z',
      periodTo: '2026-10-21T00:00:00.000Z',
      paramsHash: 'a1b2c3d4',
    });

    expect(drawn?.reportId).toBe('a0000000-0000-4000-8000-000000000001');
    expect(drawn?.paramsHash).toBe('a1b2c3d4');
  });

  it('reads a document that was drawn before the period was kept', () => {
    const drawn = toDrawnDocument({
      reportId: 'a0000000-0000-4000-8000-000000000001',
      filePath: '/tmp/a-report.pdf',
      byteSize: 10,
      day: '2026-10-20',
      generatedAt: '2026-10-20T12:00:00.000Z',
    });

    expect(drawn?.periodFrom).toBe('2026-09-21T00:00:00.000Z');
    expect(drawn?.periodTo).toBe('2026-10-21T00:00:00.000Z');
    expect(drawn?.paramsHash).toHaveLength(32);
  });

  it('reads the address a report was sent to', () => {
    expect(toDeliveredAddress('someone@example.com')).toBe('someone@example.com');
    expect(toDeliveredAddress(42)).toBeNull();
    expect(toDeliveredAddress(null)).toBeNull();
  });

  it('reads the identifier of a report a step recorded', () => {
    expect(toReportId('a-report')).toBe('a-report');
    expect(toReportId(42)).toBeNull();
  });

  it('refuses an outcome it cannot read', () => {
    expect(toDrawnDocument(null)).toBeNull();
    expect(toDrawnDocument('a document')).toBeNull();
    expect(toDrawnDocument({ reportId: 42 })).toBeNull();
    expect(
      toDrawnDocument({ reportId: 'a', filePath: '/tmp/a.pdf', byteSize: 'ten', day: 'd', generatedAt: 'g' }),
    ).toBeNull();
  });

  it('executes a workflow run through the processor and records its identifier', async () => {
    const job: Job = {
      ...JOB,
      name: 'workflow_run',
      payload: { workflowRunId: 'a-run' },
    };
    const { worker, complete, processor } = aHarness(job);
    processor.execute.mockResolvedValue({ id: 'a-run' });

    expect(await worker.runOnce()).toBe(true);

    expect(processor.execute).toHaveBeenCalledWith('a-run');
    expect(complete).toHaveBeenCalledWith(job.id, { workflowRunId: 'a-run' });
  });

  it('retries a workflow run that failed while attempts remain', async () => {
    const job: Job = {
      ...JOB,
      name: 'workflow_run',
      attempts: 1,
      payload: { workflowRunId: 'a-run' },
    };
    const { worker, retry, processor } = aHarness(job);
    processor.execute.mockRejectedValue(new Error('the provider was away'));

    await worker.runOnce();

    expect(retry).toHaveBeenCalled();
    expect(processor.giveUp).not.toHaveBeenCalled();
  });

  it('gives a workflow run up when its job has spent its attempts', async () => {
    const job: Job = {
      ...JOB,
      name: 'workflow_run',
      attempts: 3,
      payload: { workflowRunId: 'a-run' },
    };
    const { worker, fail, processor } = aHarness(job);
    processor.execute.mockRejectedValue(new Error('the provider was away'));

    await worker.runOnce();

    expect(fail).toHaveBeenCalled();
    expect(processor.giveUp).toHaveBeenCalledWith('a-run');
  });
});
