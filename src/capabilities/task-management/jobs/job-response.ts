import { API_PREFIX } from '../../service-runtime/service-identity';
import type { Job } from './job';
import type { JobPage } from './job.repository';

export interface JobResponseBody {
  readonly id: string;
  readonly status: string;
  readonly kind: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly waitMs: number | null;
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
    kind: job.name === 'workflow_run' ? 'workflow_run' : (job.payload.kind ?? 'usage'),
    attempts: job.attempts,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt === null ? null : job.startedAt.toISOString(),
    completedAt: job.completedAt === null ? null : job.completedAt.toISOString(),
    waitMs: waitOf(job),
    reportId: job.result?.reportId ?? null,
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

   
                                                                   
  
                                                                           
                                   
   
function waitOf(job: Job): number | null {
  if (job.startedAt === null) {
    return null;
  }

  return job.startedAt.getTime() - job.createdAt.getTime();
}

export function jobLocation(jobId: string): string {
  return `/${API_PREFIX}/jobs/${jobId}`;
}

export interface JobPageResponse {
  readonly items: readonly JobResponseBody[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

export function toJobPageResponse(page: JobPage): JobPageResponse {
  return {
    items: page.items.map(toJobResponse),
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    totalPages: page.totalPages,
  };
}
