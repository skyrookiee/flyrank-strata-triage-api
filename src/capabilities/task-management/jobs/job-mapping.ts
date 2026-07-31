import type { Job, JobName, JobPayload, JobResult, JobState, JobStep } from './job';
import { isReportKind } from '../reporting/report-kind';

export const JOB_COLUMNS = [
  'id',
  'owner_id',
  'name',
  'payload',
  'state',
  'attempts',
  'max_attempts',
  'available_at',
  'result',
  'failure_reason',
  'created_at',
  'started_at',
  'completed_at',
] as const;

export interface JobRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly payload: unknown;
  readonly state: string;
  readonly attempts: number;
  readonly max_attempts: number;
  readonly available_at: Date;
  readonly result: unknown;
  readonly failure_reason: string | null;
  readonly created_at: Date;
  readonly started_at: Date | null;
  readonly completed_at: Date | null;
}

export interface JobStepRow {
  readonly position: number;
  readonly name: string;
  readonly state: string;
  readonly output: unknown;
  readonly failure_reason: string | null;
  readonly started_at: Date;
  readonly finished_at: Date | null;
}

export const JOB_COLUMN_LIST = JOB_COLUMNS.join(', ');

export function toJob(row: JobRow, steps: readonly JobStep[] = []): Job {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name as JobName,
    payload: toPayload(row.payload),
    state: row.state as JobState,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    availableAt: row.available_at,
    result: toResult(row.result),
    failureReason: row.failure_reason,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    steps,
  };
}

export function toJobStep(row: JobStepRow): JobStep {
  return {
    position: row.position,
    name: row.name,
    state: toStepState(row.state),
    output: row.output,
    failureReason: row.failure_reason,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

function toStepState(value: string): JobStep['state'] {
  if (value === 'done') {
    return 'done';
  }

  return value === 'failed' ? 'failed' : 'running';
}

function toPayload(value: unknown): JobPayload {
  if (typeof value !== 'object' || value === null) {
    return { kind: 'usage', force: false };
  }

  const payload = value as {
    kind?: unknown;
    force?: unknown;
    reportId?: unknown;
    deliver?: unknown;
    workflowRunId?: unknown;
    workflowId?: unknown;
    taskId?: unknown;
  };
  const kind = typeof payload.kind === 'string' && isReportKind(payload.kind) ? payload.kind : 'usage';
  const reportId = typeof payload.reportId === 'string' ? payload.reportId : undefined;
  const deliver = payload.deliver === 'email' ? 'email' : undefined;
  const workflowRunId = typeof payload.workflowRunId === 'string' ? payload.workflowRunId : undefined;
  const workflowId = typeof payload.workflowId === 'string' ? payload.workflowId : undefined;
  const taskId = typeof payload.taskId === 'string' ? payload.taskId : undefined;

  return {
    kind,
    force: payload.force === true,
    ...(reportId === undefined ? {} : { reportId }),
    ...(deliver === undefined ? {} : { deliver }),
    ...(workflowRunId === undefined ? {} : { workflowRunId }),
    ...(workflowId === undefined ? {} : { workflowId }),
    ...(taskId === undefined ? {} : { taskId }),
  };
}

function toResult(value: unknown): JobResult | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const result = value as { reportId?: unknown; workflowRunId?: unknown };

  if (typeof result.reportId !== 'string' && typeof result.workflowRunId !== 'string') {
    return null;
  }

  return {
    ...(typeof result.reportId === 'string' ? { reportId: result.reportId } : {}),
    ...(typeof result.workflowRunId === 'string' ? { workflowRunId: result.workflowRunId } : {}),
  };
}
