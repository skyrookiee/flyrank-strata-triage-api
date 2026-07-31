import {
  toWorkflowRunResponse,
  workflowRunLocation,
} from '../../src/capabilities/task-management/workflow-run-response';
import type { WorkflowRun } from '../../src/capabilities/task-management/domain/workflow-run';

function aRun(): WorkflowRun {
  return {
    id: '9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b',
    ownerId: 'owner-id',
    workflowId: 'workflow-id',
    taskId: 'task-id',
    state: 'completed',
    startedAt: new Date('2026-10-26T10:00:00.000Z'),
    finishedAt: new Date('2026-10-26T10:00:01.000Z'),
    steps: [
      {
        position: 1,
        nodeId: 'first',
        answer: 'YES',
        outcome: 'completed',
        failureReason: null,
        elapsedMs: 12,
        attempts: 1,
      },
      {
        position: 2,
        nodeId: 'second',
        answer: null,
        outcome: 'failed',
        failureReason: 'ai_provider_timeout',
        elapsedMs: 40,
        attempts: 1,
      },
    ],
  };
}

describe('the run as a caller sees it', () => {
  it('carries the run and its steps', () => {
    const response = toWorkflowRunResponse(aRun());

    expect(response.id).toBe('9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b');
    expect(response.workflowId).toBe('workflow-id');
    expect(response.taskId).toBe('task-id');
    expect(response.state).toBe('completed');
    expect(response.startedAt).toBe('2026-10-26T10:00:00.000Z');
    expect(response.finishedAt).toBe('2026-10-26T10:00:01.000Z');
    expect(response.steps).toHaveLength(2);
  });

  it('carries no owner, because the caller already knows they own the run', () => {
    expect(Object.keys(toWorkflowRunResponse(aRun()))).not.toContain('ownerId');
  });

  it('carries each step with its node, its answer and its outcome', () => {
    const steps = toWorkflowRunResponse(aRun()).steps;

    expect(steps[0]).toEqual({
      position: 1,
      nodeId: 'first',
      answer: 'YES',
      outcome: 'completed',
      failureReason: null,
      elapsedMs: 12,
      attempts: 1,
    });
  });

  it('carries the reason a step failed', () => {
    const steps = toWorkflowRunResponse(aRun()).steps;

    expect(steps[1]?.outcome).toBe('failed');
    expect(steps[1]?.failureReason).toBe('ai_provider_timeout');
    expect(steps[1]?.answer).toBeNull();
  });

  it('carries a run that has not finished as one with no finishing moment', () => {
    const run = { ...aRun(), state: 'running' as const, finishedAt: null };
    const response = toWorkflowRunResponse(run);

    expect(response.state).toBe('running');
    expect(response.finishedAt).toBeNull();
  });

  it('names where the admitted run can be polled', () => {
    expect(workflowRunLocation('a-workflow', 'a-run')).toBe('/api/v1/workflows/a-workflow/runs/a-run');
  });
});
