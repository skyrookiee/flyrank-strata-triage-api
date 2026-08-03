import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import { MetricsService } from '../../service-runtime/metrics/metrics.service';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { MailService } from '../reporting/mail.service';
import { ReportDeliveryService } from '../reporting/report-delivery.service';
import { ReportMaker } from '../reporting/report-maker';
import type { DrawnDocument } from '../reporting/report-maker';
import { ReportMaintenance } from '../reporting/report-maintenance';
import { resolveReportPeriod } from '../reporting/report-period';
import { reportParamsHash } from '../reporting/report-params';
import { fromStoredReport, toReportData } from '../reporting/report-data';
import { API_PREFIX } from '../../service-runtime/service-identity';
import { WorkflowRunProcessor } from '../workflows/workflow-run-processor';
import type { Job, JobResult } from './job';
import { backoffMs } from './job-backoff';
import { JobRepository } from './job.repository';
import { ScheduleRepository } from './schedule.repository';

@Injectable()
export class JobWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobWorker.name);
  private readonly leaseOwner = `worker-${randomUUID()}`;
  private readonly startedAt = new Date();
  private timer: NodeJS.Timeout | undefined;
  private held = 0;
  private maintenanceAt = 0;
  private heartbeatAt = 0;
  private stopped = false;

  constructor(
    private readonly jobs: JobRepository,
    private readonly schedules: ScheduleRepository,
    private readonly maker: ReportMaker,
    private readonly maintenance: ReportMaintenance,
    private readonly mail: MailService,
    private readonly deliveries: ReportDeliveryService,
    private readonly metrics: MetricsService,
    private readonly workflowRuns: WorkflowRunProcessor,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  onModuleInit(): void {
    if (!this.configuration.jobs.workerEnabled) {
      return;
    }

    this.stopped = false;
    const interval = this.configuration.jobs.pollIntervalMs;

    if (interval === 0) {
      return;
    }

    this.timer = setInterval(() => {
      void this.takeWork();
    }, interval);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    this.stopped = true;

    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async takeWork(): Promise<void> {
    if (this.stopped) {
      return;
    }

    await this.fireSchedules();
    await this.keepTheServiceTidy();

    void this.publishTheDepth();

    while (!this.stopped && this.held < this.bound()) {
      const job = await this.take();

      if (job === null) {
        break;
      }

      void this.hold(job);
    }

    if (!this.stopped) {
      await this.sayHeartbeat();
    }
  }

     
                                                     
    
                                                                      
                                                                             
                                                                           
                                    
     
  private async keepTheServiceTidy(): Promise<void> {
    const now = Date.now();
    const interval = this.configuration.jobs.maintenanceIntervalMs;

    if (this.maintenanceAt !== 0 && now - this.maintenanceAt < interval) {
      return;
    }

    this.maintenanceAt = now;

    try {
      await this.maintenance.run(new Date(now));
    } catch (error) {
      this.logger.error(`the housekeeping of the service failed: ${describe(error)}`);
    }
  }

  private async publishTheDepth(): Promise<void> {
    try {
      const depth = await this.jobs.pendingCount();

      this.metrics.gauge('strata_gauge_queue_depth', 'The pieces of work that are waiting.', depth);
    } catch (error) {
      this.logger.error(`the depth of the queue could not be read: ${describe(error)}`);
    }
  }

     
                                                        
    
                                                                              
                                                                             
                                                                           
                                              
     
  private async sayHeartbeat(): Promise<void> {
    const now = Date.now();
    const interval = this.configuration.jobs.heartbeatIntervalMs ?? 60_000;

    if (this.heartbeatAt !== 0 && now - this.heartbeatAt < interval) {
      return;
    }

    this.heartbeatAt = now;

    try {
      const counts = await this.jobs.stateCounts();

      this.logger.log(
        {
          event: 'worker_heartbeat',
          pending: counts.pending,
          running: counts.running,
          done: counts.done,
          failed: counts.failed,
          uptimeSeconds: Math.floor((now - this.startedAt.getTime()) / 1000),
        },
        'the queue at the heartbeat',
      );
    } catch (error) {
      this.logger.error(`the heartbeat of the queue could not be read: ${describe(error)}`);
    }
  }

  private async fireSchedules(): Promise<void> {
    try {
      await this.schedules.fireDue(this.startedAt, this.configuration.jobs.maxAttempts);
    } catch (error) {
      this.logger.error(`the worker could not fire a schedule: ${describe(error)}`);
    }
  }

  async runOnce(): Promise<boolean> {
    const job = await this.take();

    await this.sayHeartbeat();

    if (job === null) {
      await this.publishTheDepth();

      return false;
    }

    await this.hold(job);
    await this.publishTheDepth();

    return true;
  }

  private async take(): Promise<Job | null> {
    if (this.stopped || this.held >= this.bound()) {
      return null;
    }

    this.held += 1;

    let job: Job | null = null;

    try {
      job = await this.jobs.lease(this.leaseOwner, this.configuration.jobs.leaseSeconds);
    } catch (error) {
      this.logger.error(`the worker could not take a job: ${describe(error)}`);
    }

    if (job === null) {
      this.held -= 1;
    }

    return job;
  }

  private async hold(job: Job): Promise<void> {
    try {
      await this.run(job);
    } finally {
      this.held -= 1;
    }
  }

  private bound(): number {
    return this.configuration.jobs.maxConcurrency;
  }

  private async run(job: Job): Promise<void> {
    try {
      const result = job.name === 'workflow_run' ? await this.runWorkflowRunJob(job) : await this.runReportJob(job);
      await this.jobs.complete(job.id, result);
      this.measureTheWait(job);
    } catch (error) {
      await this.afterFailure(job, error);
    }
  }

     
                                                   
    
                                                                           
                                                                              
                                                                
     
  private async runWorkflowRunJob(job: Job): Promise<JobResult> {
    const runId = job.payload.workflowRunId;

    if (runId === undefined) {
      throw new Error('the work does not name the workflow run it is for');
    }

    const run = await this.workflowRuns.execute(runId);

    return { workflowRunId: run.id };
  }

     
                                                                     
    
                                                                            
                                                                          
                         
     
  private measureTheWait(job: Job): void {
    if (job.startedAt === null) {
      return;
    }

    this.metrics.gauge(
      'strata_gauge_job_wait_milliseconds',
      'The milliseconds the last piece of work waited before it was taken.',
      job.startedAt.getTime() - job.createdAt.getTime(),
    );
  }

     
                                                                    
    
                                                                            
                                                                           
                                                                            
                                                                             
          
    
                                                                         
                                                                          
                                                                          
                                                                             
                                             
     
  private async afterFailure(job: Job, error: unknown): Promise<void> {
    const reason = describe(error);
    const admitted = job.payload.reportId;
    const workflowRunId = job.payload.workflowRunId;

    if (admitted !== undefined) {
      try {
        await this.maker.fail(admitted, reason);
      } catch (recordingError) {
        this.logger.error(`the failure of a report could not be recorded: ${describe(recordingError)}`);
      }
    }

    try {
      if (job.attempts < job.maxAttempts) {
        const { backoffBaseMs, backoffMaxMs } = this.configuration.jobs;

        await this.jobs.retry(job.id, backoffMs(job.attempts, backoffBaseMs, backoffMaxMs));

        return;
      }

      await this.jobs.fail(job.id, reason);

      if (workflowRunId !== undefined) {
        try {
          await this.workflowRuns.giveUp(workflowRunId);
        } catch (recordingError) {
          this.logger.error(`the failure of a workflow run could not be recorded: ${describe(recordingError)}`);
        }
      }

      this.metrics.count('strata_jobs_failed_total', 'The work that failed for good.', { name: job.name });
    } catch (recordingError) {
      this.logger.error(`the failure of a job could not be recorded: ${describe(recordingError)}`);
    }
  }

  private async runReportJob(job: Job): Promise<JobResult> {
    const admitted = job.payload.reportId;
    const kind = job.payload.kind;

    if (kind === undefined) {
      throw new Error('the work does not name the report it is for');
    }

    if (admitted !== undefined) {
      return this.runAdmittedReportJob(job, admitted);
    }

    const period = resolveReportPeriod({ from: null, to: null, days: null }, new Date());

    const stored = await this.step(job, 1, 'read', fromStoredReport, async () => {
      return this.maker.readStored(job.ownerId, 'usage', period);
    });

    const drawn = await this.step(job, 2, 'draw', toDrawnDocument, async () => {
      return this.maker.draw(toReportData(stored));
    });

    const reportId = await this.step(job, 3, 'record', toReportId, async () => {
      const registration = await this.maker.record(job.ownerId, kind, job.payload.force === true, drawn);

      return registration.report.id;
    });

    if (job.payload.deliver === 'email') {
      await this.step(job, 4, 'deliver', toDeliveredAddress, async () => {
        return this.deliver(reportId, stored.row.owner_email);
      });
    }

    return { reportId };
  }

     
                                                                       
    
                                                                        
                                                                        
                                                                      
     
  private async deliver(reportId: string, owner: string | null): Promise<string> {
    if (owner === null) {
      throw new Error('the account of the schedule has no address to send the report to');
    }

    const link = `${this.configuration.public.baseUrl}/${API_PREFIX}/reports/${reportId}/file`;

    await this.deliveries.deliver(reportId, owner, () =>
      this.mail.send({
        to: owner,
        subject: 'Your Strata report is ready',
        text: [
          'Your Strata report is ready.',
          '',
          `Open it here: ${link}`,
          '',
          'The link opens the document in the service. The document is not attached to this message, so every copy of it stays where it was made.',
        ].join('\n'),
      }),
    );

    return owner;
  }

     
                                           
    
                                                                          
                                                                           
                      
     
  private async runAdmittedReportJob(job: Job, reportId: string): Promise<JobResult> {
    const stored = await this.step(job, 1, 'read', fromStoredReport, async () => {
      const admitted = await this.maker.admittedStored(job.ownerId, reportId);

      if (admitted === null) {
        throw new Error(`the report ${reportId} that the job was asked to draw is gone`);
      }

      return admitted;
    });

    const drawn = await this.step(job, 2, 'draw', toDrawnDocument, async () => {
      return this.maker.draw(toReportData(stored), reportId);
    });

    await this.step(job, 3, 'record', toReportId, async () => {
      await this.maker.complete(reportId, drawn);

      return reportId;
    });

    return { reportId };
  }

  private async step<T>(
    job: Job,
    position: number,
    name: string,
    revive: (value: unknown) => T | null,
    work: () => Promise<T>,
  ): Promise<T> {
    const finished = job.steps.find((step) => step.position === position && step.state === 'done');

    if (finished !== undefined) {
      const carried = revive(finished.output);

      if (carried === null) {
        throw new Error(`the step "${name}" of the job recorded an outcome that cannot be read`);
      }

      return carried;
    }

    await this.jobs.beginStep(job.id, position, name);

    try {
      const output = await work();
      await this.jobs.completeStep(job.id, position, output);

      return output;
    } catch (error) {
      await this.jobs.failStep(job.id, position, describe(error));

      throw error;
    }
  }
}

export function toDrawnDocument(value: unknown): DrawnDocument | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const drawn = value as {
    reportId?: unknown;
    filePath?: unknown;
    byteSize?: unknown;
    day?: unknown;
    generatedAt?: unknown;
    periodFrom?: unknown;
    periodTo?: unknown;
    paramsHash?: unknown;
  };

  if (
    typeof drawn.reportId !== 'string' ||
    typeof drawn.filePath !== 'string' ||
    typeof drawn.byteSize !== 'number' ||
    typeof drawn.day !== 'string' ||
    typeof drawn.generatedAt !== 'string'
  ) {
    return null;
  }

  const periodFrom = asMoment(drawn.periodFrom) ?? periodBefore(drawn.day);
  const periodTo = asMoment(drawn.periodTo) ?? periodAfter(drawn.day);

  return {
    reportId: drawn.reportId,
    filePath: drawn.filePath,
    byteSize: drawn.byteSize,
    day: drawn.day,
    generatedAt: drawn.generatedAt,
    periodFrom,
    periodTo,
    paramsHash:
      typeof drawn.paramsHash === 'string'
        ? drawn.paramsHash
        : reportParamsHash('usage', new Date(periodFrom), new Date(periodTo)),
  };
}

export function toReportId(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

   
                                    
  
                                                                     
                                             
   
export function toDeliveredAddress(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

   
                                                                   
  
                                                                            
                                                                     
   
function periodBefore(day: string): string {
  return new Date(new Date(`${day}T00:00:00.000Z`).getTime() - 29 * 24 * 60 * 60 * 1000).toISOString();
}

function periodAfter(day: string): string {
  return new Date(new Date(`${day}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000).toISOString();
}

function asMoment(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  return Number.isNaN(new Date(value).getTime()) ? null : value;
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return 'the work failed for a reason the service could not name';
}
