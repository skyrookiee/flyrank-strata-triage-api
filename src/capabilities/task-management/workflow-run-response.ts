import type { RunState, RunStep, WorkflowRun } from './domain/workflow-run';

export interface WorkflowRunResponse {
  readonly id: string;
  readonly workflowId: string;
  readonly taskId: string;
  readonly state: RunState;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly steps: readonly RunStep[];
}

export function toWorkflowRunResponse(run: WorkflowRun): WorkflowRunResponse {
  return {
    id: run.id,
    workflowId: run.workflowId,
    taskId: run.taskId,
    state: run.state,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt === null ? null : run.finishedAt.toISOString(),
    steps: run.steps,
  };
}
