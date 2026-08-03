import { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import type { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import type { ScheduleRepository } from '../../src/capabilities/task-management/jobs/schedule.repository';
import type { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import type { ReportMaintenance } from '../../src/capabilities/task-management/reporting/report-maintenance';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import type { MailService } from '../../src/capabilities/task-management/reporting/mail.service';
import type { ReportDeliveryService } from '../../src/capabilities/task-management/reporting/report-delivery.service';
import type { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

const configuration = (workerEnabled: boolean, pollIntervalMs: number): ServiceConfiguration =>
  ({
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
      workerEnabled,
      pollIntervalMs,
      leaseSeconds: 60,
      maxAttempts: 3,
      backoffBaseMs: 1000,
      backoffMaxMs: 60000,
      maxConcurrency: 1,
    },
  }) as unknown as ServiceConfiguration;

function aWorker(
  workerEnabled: boolean,
  pollIntervalMs: number,
): {
  readonly worker: JobWorker;
  readonly lease: jest.Mock;
} {
  const lease = jest.fn();
  const jobs = { lease } as unknown as JobRepository;
  const schedules = { fireDue: jest.fn() } as unknown as ScheduleRepository;
  const maker = {} as unknown as ReportMaker;
  const maintenance = { run: jest.fn() } as unknown as ReportMaintenance;

  return {
    worker: new JobWorker(
      jobs,
      schedules,
      maker,
      maintenance,
      { send: jest.fn() } as unknown as MailService,
      { deliver: jest.fn() } as unknown as ReportDeliveryService,
      new MetricsService(),
      { execute: jest.fn(), giveUp: jest.fn() } as unknown as WorkflowRunProcessor,
      configuration(workerEnabled, pollIntervalMs),
    ),
    lease,
  };
}

describe('the worker of the service', () => {
  it('takes no work when the worker is switched off', () => {
    const { worker, lease } = aWorker(false, 10);

    worker.onModuleInit();

    expect(lease).not.toHaveBeenCalled();

    worker.onModuleDestroy();
  });

  it('takes no work when the poll interval is zero', () => {
    const { worker, lease } = aWorker(true, 0);

    worker.onModuleInit();

    expect(lease).not.toHaveBeenCalled();

    worker.onModuleDestroy();
  });
});
