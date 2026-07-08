import { API_PREFIX } from '../../service-runtime/service-identity';
import type { Job } from './job';

export interface JobResponseBody {
  readonly id: string;
  readonly status: string;
  readonly kind: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly reportId: string | null;
  readonly failureReason: string | null;
  readonly steps: readonly JobStepResponseBody[];
}

export interface JobStepResponseBody {
  readonly position: number;
  readonly name: string;
  readonly state: string;
  readonly failureReason: string | null;
  readonly finishedAt: string | null;
}

export function toJobResponse(job: Job): JobResponseBody {
  return {
    id: job.id,
    status: job.state,
    kind: job.payload.kind,
    attempts: job.attempts,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt === null ? null : job.startedAt.toISOString(),
    completedAt: job.completedAt === null ? null : job.completedAt.toISOString(),
    reportId: job.result === null ? null : job.result.reportId,
    failureReason: job.failureReason,
    steps: job.steps.map((step) => ({
      position: step.position,
      name: step.name,
      state: step.state,
      failureReason: step.failureReason,
      finishedAt: step.finishedAt === null ? null : step.finishedAt.toISOString(),
    })),
  };
}

export function jobLocation(jobId: string): string {
  return `/${API_PREFIX}/jobs/${jobId}`;
}
