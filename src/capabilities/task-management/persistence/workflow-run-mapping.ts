import type { RunState, RunStep, StepFailure, StepOutcome, WorkflowRun } from '../domain/workflow-run';
import type { Decision } from '../../ai-triage/decision/decision-validator';

export const WORKFLOW_RUN_COLUMNS = 'id, owner_id, workflow_id, task_id, state, started_at, finished_at';

export const WORKFLOW_RUN_STEP_COLUMNS =
  'id, run_id, position, node_id, answer, outcome, failure_reason, elapsed_ms, attempts';

export interface WorkflowRunRow {
  readonly id: string;
  readonly owner_id: string;
  readonly workflow_id: string;
  readonly task_id: string;
  readonly state: string;
  readonly started_at: Date;
  readonly finished_at: Date | null;
}

export interface WorkflowRunStepRow {
  readonly id: string;
  readonly run_id: string;
  readonly position: number;
  readonly node_id: string;
  readonly answer: string | null;
  readonly outcome: string;
  readonly failure_reason: string | null;
  readonly elapsed_ms: number;
  readonly attempts: number;
}

export function toRunStep(row: WorkflowRunStepRow): RunStep {
  return {
    position: row.position,
    nodeId: row.node_id,
    answer: row.answer as Decision | null,
    outcome: row.outcome as StepOutcome,
    failureReason: row.failure_reason as StepFailure | null,
    elapsedMs: row.elapsed_ms,
    attempts: row.attempts,
  };
}

export function toWorkflowRun(row: WorkflowRunRow, steps: readonly RunStep[]): WorkflowRun {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workflowId: row.workflow_id,
    taskId: row.task_id,
    state: row.state as RunState,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    steps,
  };
}
