import type { ReportKind } from '../reporting/report';
import type { ScheduleDelivery } from './job-schedule';

export type JobState = 'pending' | 'running' | 'done' | 'failed';

export type JobName = 'report' | 'workflow_run';

export interface JobPayload {
  readonly kind?: ReportKind;
  readonly force?: boolean;
  readonly reportId?: string;
  readonly deliver?: ScheduleDelivery;
  readonly workflowRunId?: string;
  readonly workflowId?: string;
  readonly taskId?: string;
}

export interface JobResult {
  readonly reportId?: string;
  readonly workflowRunId?: string;
}

export interface JobStep {
  readonly position: number;
  readonly name: string;
  readonly state: 'running' | 'done' | 'failed';
  readonly output: unknown;
  readonly failureReason: string | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export interface Job {
  readonly id: string;
  readonly ownerId: string;
  readonly name: JobName;
  readonly payload: JobPayload;
  readonly state: JobState;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly availableAt: Date;
  readonly result: JobResult | null;
  readonly failureReason: string | null;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
  readonly steps: readonly JobStep[];
}
