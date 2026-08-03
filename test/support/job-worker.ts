import type { DataSource } from 'typeorm';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { ScheduleRepository } from '../../src/capabilities/task-management/jobs/schedule.repository';
import { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import { DeterministicReportRenderer } from './deterministic-report-renderer';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import type { ReportAggregateRow } from '../../src/capabilities/task-management/reporting/report-data';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import { ReportDeliveryRepository } from '../../src/capabilities/task-management/reporting/report-delivery.repository';
import { ReportDeliveryService } from '../../src/capabilities/task-management/reporting/report-delivery.service';
import { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import { ReportMaintenance } from '../../src/capabilities/task-management/reporting/report-maintenance';
import type { ReportData } from '../../src/capabilities/task-management/reporting/report-data';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import { MailService } from '../../src/capabilities/task-management/reporting/mail.service';
import type { MailTransport, OutgoingMessage } from '../../src/capabilities/task-management/reporting/mail.service';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildTestDataSource } from './database';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';
import type { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';

   
                                                
  
                                                                               
                                                                              
                                                                              
                                                                                 
   

export class CountingRenderer implements ReportRenderer {
  drawn = 0;

  async render(report: ReportData): Promise<Buffer> {
    this.drawn += 1;

    return new DeterministicReportRenderer().render(report);
  }
}

export class FailingRenderer implements ReportRenderer {
  render(): Promise<Buffer> {
    return Promise.reject(new Error('the document could not be drawn'));
  }
}

export class FlakyRenderer implements ReportRenderer {
  private attempts = 0;

  async render(report: ReportData): Promise<Buffer> {
    this.attempts += 1;

    if (this.attempts === 1) {
      throw new Error('the document could not be drawn the first time');
    }

    return new DeterministicReportRenderer().render(report);
  }
}

export class GatedRenderer implements ReportRenderer {
  started = 0;

  constructor(private readonly gate: Promise<void>) {}

  async render(): Promise<Buffer> {
    this.started += 1;

    await this.gate;

    return Buffer.from('%PDF-1.4 gated');
  }
}

class CountingAggregateRepository extends ReportAggregateRepository {
  constructor(
    dataSource: DataSource,
    private readonly counts: { reads: number },
  ) {
    super(dataSource);
  }

  override async aggregate(ownerId: string, from: Date, to: Date): Promise<ReportAggregateRow> {
    this.counts.reads += 1;

    return super.aggregate(ownerId, from, to);
  }
}

   
                          
  
                                                                              
                                                              
   
export class RecordingMailbox implements MailTransport {
  readonly messages: OutgoingMessage[] = [];

  send(message: OutgoingMessage): Promise<void> {
    this.messages.push(message);

    return Promise.resolve();
  }

     
                            
    
                                                                           
                           
     
  empty(): void {
    this.messages.length = 0;
  }
}

export function deferred(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = () => resolve();
  });

  return { promise, release };
}

   
                                                             
  
                                                                          
                                                                     
                                                                          
                                                       
   
export async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 1_500; attempt += 1) {
    if (await condition()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error('the work was still waiting after the suite waited for it');
}

export interface JobFixture {
  readonly dataSource: DataSource;
  readonly jobs: JobRepository;
  readonly schedules: ScheduleRepository;
  readonly reports: ReportRepository;
  readonly worker: JobWorker;
  readonly renderer: CountingRenderer;
  workerWith(bounds: Partial<ServiceConfiguration['jobs']>, reportRenderer?: ReportRenderer): JobWorker;
  drain(): Promise<void>;
  admit(ownerId: string, budget: number): Promise<string>;
  reads(): number;
  schedule(ownerId: string, intervalMinutes: number, nextFireAt: Date): Promise<string>;
  makeDue(jobId: string): Promise<void>;
  account(email: string): Promise<string>;
  mailbox: RecordingMailbox;
}

export async function buildJobFixture(): Promise<JobFixture> {
  const dataSource = buildTestDataSource();

  await dataSource.initialize();

  const jobs = new JobRepository(dataSource);
  const schedules = new ScheduleRepository(dataSource, jobs);
  const reports = new ReportRepository(dataSource);
  const renderer = new CountingRenderer();
  const configuration = loadConfiguration();
  const counts = { reads: 0 };

  const makerWith = (reportRenderer: ReportRenderer): ReportMaker =>
    new ReportMaker(
      new CountingAggregateRepository(dataSource, counts),
      new ReportFileStore(configuration),
      reports,
      reportRenderer,
      configuration,
      new MetricsService(),
    );

  const maintenance = new ReportMaintenance(reports, new ReportFileStore(configuration));
  const mailbox = new RecordingMailbox();
  const metrics = new MetricsService();
  const mail = new MailService(mailbox, {
    ...configuration,
    mail: { ...configuration.mail, enabled: true },
  });
  const deliveries = new ReportDeliveryService(new ReportDeliveryRepository(dataSource));

  const workerWith = (
    bounds: Partial<ServiceConfiguration['jobs']>,
    reportRenderer: ReportRenderer = renderer,
  ): JobWorker =>
    new JobWorker(
      jobs,
      schedules,
      makerWith(reportRenderer),
      maintenance,
      mail,
      deliveries,
      metrics,
      {} as unknown as WorkflowRunProcessor,
      {
        ...configuration,
        jobs: { ...configuration.jobs, ...bounds },
      },
    );

  const drain = async (): Promise<void> => {
    await dataSource.query(
      `UPDATE background_jobs
          SET state = 'failed', failure_reason = 'the queue was emptied by the suite', completed_at = now()
        WHERE state IN ('pending', 'running')`,
    );

    counts.reads = 0;
  };

  const admit = async (ownerId: string, budget: number): Promise<string> => {
    const job = await jobs.enqueue(ownerId, 'report', { kind: 'usage', force: false }, budget);

    return job.id;
  };

  const makeDue = async (jobId: string): Promise<void> => {
    await dataSource.query("UPDATE background_jobs SET available_at = now() - interval '1 second' WHERE id = $1", [
      jobId,
    ]);
  };

  const schedule = async (ownerId: string, intervalMinutes: number, nextFireAt: Date): Promise<string> => {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO job_schedules (owner_id, name, interval_minutes, next_fire_at)
       VALUES ($1, 'report', $2, $3)
       ON CONFLICT (owner_id, name) DO UPDATE
          SET interval_minutes = EXCLUDED.interval_minutes, next_fire_at = EXCLUDED.next_fire_at
       RETURNING id`,
      [ownerId, intervalMinutes, nextFireAt],
    );

    return (rows[0] as { id: string }).id;
  };

  const account = async (email: string): Promise<string> => {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return (rows[0] as { id: string }).id;
  };

  return {
    dataSource,
    jobs,
    schedules,
    reports,
    worker: workerWith({}),
    renderer,
    workerWith,
    drain,
    admit,
    reads: () => counts.reads,
    schedule,
    makeDue,
    account,
    mailbox,
  };
}
