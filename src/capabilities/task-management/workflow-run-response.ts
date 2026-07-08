import type { Decision } from '../ai-triage/decision/decision-validator';
import type { RunState, RunStep, StepFailure, StepOutcome, WorkflowRun } from './domain/workflow-run';

export interface WorkflowRunResponse {
  readonly id: string;
  readonly workflowId: string;
  readonly taskId: string;
  readonly state: RunState;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly steps: readonly RunStepResponse[];
}

export interface RunStepResponse {
  readonly position: number;
  readonly nodeId: string;
  readonly answer: Decision | null;
  readonly outcome: StepOutcome;
  readonly failureReason: StepFailure | null;
  readonly elapsedMs: number;
  readonly attempts: number;
}

export function toRunStepResponse(step: RunStep): RunStepResponse {
  return {
    position: step.position,
    nodeId: step.nodeId,
    answer: step.answer,
    outcome: step.outcome,
    failureReason: step.failureReason,
    elapsedMs: step.elapsedMs,
    attempts: step.attempts,
  };
}

export function toWorkflowRunResponse(run: WorkflowRun): WorkflowRunResponse {
  return {
    id: run.id,
    workflowId: run.workflowId,
    taskId: run.taskId,
    state: run.state,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt === null ? null : run.finishedAt.toISOString(),
    steps: run.steps.map(toRunStepResponse),
  };
}
