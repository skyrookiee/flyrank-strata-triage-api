import type { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import type { DecisionOutcome } from '../../src/capabilities/ai-triage/decision/decision-outcome';
import type { DecisionStore } from '../../src/capabilities/ai-triage/decision/decision-store';
import type { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import { AiDisabledError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { RunStep, WorkflowRun } from '../../src/capabilities/task-management/domain/workflow-run';
import type { Workflow } from '../../src/capabilities/task-management/domain/workflow';
import type { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import type { WorkflowRepository } from '../../src/capabilities/task-management/persistence/workflow.repository';
import type { WorkflowRunRepository } from '../../src/capabilities/task-management/persistence/workflow-run.repository';
import { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';

const OWNER = '0d2f6a1c-1111-2222-3333-444455556666';
const WORKFLOW_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const TASK_ID = '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const RUN_ID = '3b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e';

const GRAPH = {
  nodes: [
    { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
    { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
  ],
};

const WORKFLOW: Workflow = {
  id: WORKFLOW_ID,
  ownerId: OWNER,
  name: 'The triage workflow',
  graph: GRAPH,
  createdAt: new Date('2026-10-01T00:00:00.000Z'),
  updatedAt: new Date('2026-10-01T00:00:00.000Z'),
};

const TASK = {
  id: TASK_ID,
  ownerId: OWNER,
  title: 'Checkout returns 500',
  description: 'Reproduced on staging.',
};

function aRun(overrides: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    id: RUN_ID,
    ownerId: OWNER,
    workflowId: WORKFLOW_ID,
    taskId: TASK_ID,
    state: 'pending',
    startedAt: new Date('2026-10-01T00:00:00.000Z'),
    finishedAt: null,
    steps: [],
    ...overrides,
  };
}

function aStep(overrides: Partial<RunStep> = {}): RunStep {
  return {
    position: 1,
    nodeId: 'first',
    answer: 'YES',
    outcome: 'completed',
    failureReason: null,
    elapsedMs: 10,
    attempts: 1,
    ...overrides,
  };
}

function aSuccess(decision: 'YES' | 'NO' = 'YES'): DecisionOutcome {
  return {
    status: 'success',
    decision,
    model: 'a-model',
    promptVersion: 'a-version',
    durationMs: 12,
    inputTokens: 10,
    outputTokens: 1,
  };
}

function aHarness(
  run: WorkflowRun = aRun(),
  workflow: Workflow = WORKFLOW,
): {
  readonly processor: WorkflowRunProcessor;
  readonly runs: {
    findByIdOnly: jest.Mock;
    claim: jest.Mock;
    recordStep: jest.Mock;
    finish: jest.Mock;
  };
  readonly decide: jest.Mock;
  readonly record: jest.Mock;
  readonly consume: jest.Mock;
  readonly workflows: { findById: jest.Mock };
  readonly tasks: { findById: jest.Mock };
} {
  const runs = {
    findByIdOnly: jest.fn().mockResolvedValue(run),
    claim: jest.fn().mockResolvedValue(true),
    recordStep: jest.fn().mockResolvedValue(undefined),
    finish: jest.fn((_runId: string, state: string) => Promise.resolve(aRun({ state: state as WorkflowRun['state'] }))),
  };
  const workflows = { findById: jest.fn().mockResolvedValue(workflow) };
  const tasks = { findById: jest.fn().mockResolvedValue(TASK) };
  const decide = jest.fn();
  const record = jest.fn().mockResolvedValue(undefined);
  const consume = jest.fn().mockReturnValue({ allowed: true });

  const processor = new WorkflowRunProcessor(
    tasks as unknown as TaskRepository,
    workflows as unknown as WorkflowRepository,
    runs as unknown as WorkflowRunRepository,
    { decide } as unknown as DecisionOperation,
    { record } as unknown as DecisionStore,
    { consume } as unknown as RateLimiter,
  );

  return { processor, runs, decide, record, consume, workflows, tasks };
}

describe('the workflow run processor', () => {
  it('refuses a run that does not exist', async () => {
    const { processor, runs } = aHarness();
    runs.findByIdOnly.mockResolvedValue(null);

    await expect(processor.execute(RUN_ID)).rejects.toThrow('is gone');
  });

  it('leaves a run that has already ended alone', async () => {
    const { processor, runs } = aHarness(aRun({ state: 'completed' }));

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('completed');
    expect(runs.claim).not.toHaveBeenCalled();
  });

  it('refuses a run whose workflow is gone', async () => {
    const { processor, workflows } = aHarness();
    workflows.findById.mockResolvedValue(null);

    await expect(processor.execute(RUN_ID)).rejects.toThrow('of the run is gone');
  });

  it('refuses a run whose task is gone', async () => {
    const { processor, tasks } = aHarness();
    tasks.findById.mockResolvedValue(null);

    await expect(processor.execute(RUN_ID)).rejects.toThrow('of the run is gone');
  });

  it('returns the run when another attempt has already claimed it', async () => {
    const { processor, runs } = aHarness();
    runs.claim.mockResolvedValue(false);
    runs.findByIdOnly.mockResolvedValueOnce(aRun()).mockResolvedValueOnce(aRun({ state: 'running' }));

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('running');
    expect(runs.finish).not.toHaveBeenCalled();
  });

  it('walks the graph and records every step it takes', async () => {
    const { processor, decide, record, runs } = aHarness();

    decide.mockResolvedValueOnce(aSuccess('YES')).mockResolvedValueOnce(aSuccess('NO'));

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('completed');
    expect(decide).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalledTimes(2);
    expect(runs.recordStep).toHaveBeenCalledTimes(2);
    expect(runs.recordStep.mock.calls[0]?.[1]).toMatchObject({ nodeId: 'first', answer: 'YES' });
    expect(runs.recordStep.mock.calls[1]?.[1]).toMatchObject({ nodeId: 'second', answer: 'NO' });
  });

  it('resumes from the step a previous attempt recorded and asks only for the next node', async () => {
    const { processor, decide, runs } = aHarness(aRun({ steps: [aStep()] }));

    decide.mockResolvedValueOnce(aSuccess('NO'));

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('completed');
    expect(decide).toHaveBeenCalledTimes(1);
    expect(runs.recordStep).toHaveBeenCalledTimes(1);
    expect(runs.recordStep.mock.calls[0]?.[1]).toMatchObject({ nodeId: 'second', answer: 'NO' });
  });

  it('finishes the run as failed when a node fails', async () => {
    const { processor, decide, runs } = aHarness();

    decide.mockResolvedValueOnce({
      status: 'failed',
      failureClass: 'timeout',
      model: 'a-model',
      promptVersion: 'a-version',
      durationMs: 12,
    });

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('failed');
    expect(runs.finish).toHaveBeenCalledWith(RUN_ID, 'failed');
  });

  it('records a rate-limited node and ends the run without asking the model', async () => {
    const { processor, decide, consume, runs } = aHarness();

    consume.mockReturnValue({ allowed: false });

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('failed');
    expect(decide).not.toHaveBeenCalled();
    expect(runs.recordStep.mock.calls[0]?.[1]).toMatchObject({
      failureReason: 'rate_limited',
      attempts: 0,
    });
  });

  it('records a disabled capability as a failed step', async () => {
    const { processor, decide } = aHarness();

    decide.mockRejectedValueOnce(new AiDisabledError());

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('failed');
  });

  it('refuses a graph that changed under a recorded step', async () => {
    const { processor } = aHarness(aRun({ steps: [aStep({ nodeId: 'a-node-that-is-gone' })] }));

    await expect(processor.execute(RUN_ID)).rejects.toThrow('recorded the node');
  });

  it('finishes an empty graph at once', async () => {
    const { processor, runs } = aHarness(aRun(), { ...WORKFLOW, graph: { nodes: [] } });

    const run = await processor.execute(RUN_ID);

    expect(run.state).toBe('completed');
    expect(runs.claim).toHaveBeenCalledTimes(1);
    expect(runs.finish).toHaveBeenCalledWith(RUN_ID, 'completed');
  });

  it('gives up a run that is still pending', async () => {
    const { processor, runs } = aHarness();

    await processor.giveUp(RUN_ID);

    expect(runs.finish).toHaveBeenCalledWith(RUN_ID, 'failed');
  });

  it('leaves a run that has already ended when it is given up', async () => {
    const { processor, runs } = aHarness(aRun({ state: 'completed' }));

    await processor.giveUp(RUN_ID);

    expect(runs.finish).not.toHaveBeenCalled();
  });
});
