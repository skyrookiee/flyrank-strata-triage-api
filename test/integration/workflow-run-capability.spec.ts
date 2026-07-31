import { Test } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import { DecisionStore } from '../../src/capabilities/ai-triage/decision/decision-store';
import { RateLimiter } from '../../src/capabilities/ai-triage/limits/rate-limiter';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort } from '../../src/capabilities/ai-triage/provider/provider-port';
import { loadDecisionPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { CreateWorkflowCommand } from '../../src/capabilities/task-management/commands/create-workflow.command';
import { CreateWorkflowHandler } from '../../src/capabilities/task-management/commands/create-workflow.handler';
import { StartWorkflowRunCommand } from '../../src/capabilities/task-management/commands/start-workflow-run.command';
import { StartWorkflowRunHandler } from '../../src/capabilities/task-management/commands/start-workflow-run.handler';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { WorkflowRepository } from '../../src/capabilities/task-management/persistence/workflow.repository';
import { WorkflowRunRepository } from '../../src/capabilities/task-management/persistence/workflow-run.repository';
import { ReadWorkflowRunHandler } from '../../src/capabilities/task-management/queries/read-workflow-run.handler';
import { ReadWorkflowRunQuery } from '../../src/capabilities/task-management/queries/read-workflow-run.query';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import {
  TaskNotFoundError,
  ValidationFailedError,
  WorkflowNotFoundError,
  WorkflowRunNotFoundError,
} from '../../src/capabilities/service-runtime/errors/service-error';
import { buildTestDataSource } from '../support/database';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';
import { ProviderTestingModule } from '../support/provider-testing.module';

const GRAPH = {
  nodes: [
    { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
    { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
  ],
};

const CYCLIC_GRAPH = {
  nodes: [
    { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
    { id: 'second', prompt: 'Does it need a review?', yes: 'third', no: 'third' },
    { id: 'third', prompt: 'Is it urgent?', yes: 'second', no: 'second' },
    { id: 'end', prompt: 'Is it closed?', yes: null, no: null },
  ],
};

const SETTINGS: AiSettings = {
  enabled: true,
  mode: 'remote',
  baseUrl: 'http://provider.invalid',
  apiKey: 'not-a-real-key',
  model: 'strata-model',
  reasoningEffort: 'medium',
  attemptTimeoutMs: 30_000,
  totalTimeoutMs: 20_000,
  maxOutputTokens: 512,
  maxInputTokens: 8000,
  maxRetries: 2,
  maxConcurrency: 4,
  rateLimitPerMinute: 20,
};

describe('the run capability', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let workflows: WorkflowRepository;
  let runs: WorkflowRunRepository;
  let createWorkflow: CreateWorkflowHandler;
  let start: StartWorkflowRunHandler;
  let processor: WorkflowRunProcessor;
  let read: ReadWorkflowRunHandler;
  let double: DeterministicProviderDouble;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();

    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();
    const provider = module.get<ProviderPort>(PROVIDER_PORT);
    double = module.get(DeterministicProviderDouble);

    tasks = new TaskRepository(dataSource);
    workflows = new WorkflowRepository(dataSource);
    runs = new WorkflowRunRepository(dataSource);
    createWorkflow = new CreateWorkflowHandler(workflows);
    const limiter = new RateLimiter(SETTINGS.rateLimitPerMinute);
    processor = new WorkflowRunProcessor(
      tasks,
      workflows,
      runs,
      new DecisionOperation(provider, loadDecisionPromptAsset(), SETTINGS),
      new DecisionStore(dataSource),
      limiter,
    );
    start = new StartWorkflowRunHandler(tasks, workflows, runs, processor, new JobRepository(dataSource), {
      jobs: { maxAttempts: 3 },
      workflowRuns: { syncMaxNodes: 50 },
    } as unknown as ServiceConfiguration);
    read = new ReadWorkflowRunHandler(runs);
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    double.reset();
    await dataSource.query('DELETE FROM background_jobs');
    await dataSource.query('DELETE FROM workflows');
    await dataSource.query('DELETE FROM tasks');
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return rows[0]!.id;
  }

  async function aTask(ownerId: string, title: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO tasks (owner_id, title, description) VALUES ($1, $2, $3) RETURNING id',
      [ownerId, title, 'The subject of the run'],
    );

    return rows[0]!.id;
  }

  it('runs the workflow and records a step for each node it reached', async () => {
    const owner = await anAccount('run-executes@example.com');
    const taskId = await aTask(owner, 'Checkout returns 500');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    double.scriptResult({ text: 'YES', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });

    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    expect(run.state).toBe('completed');
    expect(run.steps).toHaveLength(2);
    expect(run.steps[0]?.nodeId).toBe('first');
    expect(run.steps[0]?.answer).toBe('YES');
    expect(run.steps[1]?.nodeId).toBe('second');
    expect(run.steps[1]?.position).toBe(2);
    expect(run.finishedAt).not.toBeNull();

    const decisions = new DecisionStore(dataSource);
    const recorded = await decisions.ofRun(run.id);

    expect(recorded).toHaveLength(2);
    expect(recorded.map((record) => record.nodeId)).toEqual(['first', 'second']);
    expect(recorded.every((record) => record.status === 'success')).toBe(true);
    expect(recorded.map((record) => record.decision)).toEqual(['YES', 'YES']);
  });

  it('admits the run to the queue when the fast path is off, and the processor finishes it', async () => {
    const owner = await anAccount('run-admitted@example.com');
    const taskId = await aTask(owner, 'Checkout returns 500');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));
    const admitted = new StartWorkflowRunHandler(tasks, workflows, runs, processor, new JobRepository(dataSource), {
      jobs: { maxAttempts: 3 },
      workflowRuns: { syncMaxNodes: 0 },
    } as unknown as ServiceConfiguration);

    const started = await admitted.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    expect(started.state).toBe('pending');
    expect(started.steps).toHaveLength(0);

    const jobs = await dataSource.query<{ name: string; payload: { workflowRunId: string } }[]>(
      'SELECT name, payload FROM background_jobs WHERE owner_id = $1',
      [owner],
    );

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.name).toBe('workflow_run');
    expect(jobs[0]?.payload.workflowRunId).toBe(started.id);

    double.scriptResult({ text: 'YES', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });

    const finished = await processor.execute(started.id);

    expect(finished.state).toBe('completed');
    expect(finished.steps).toHaveLength(2);
  });

  it('follows the edge the answer selects', async () => {
    const owner = await anAccount('run-follows@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(
      new CreateWorkflowCommand(owner, {
        name: 'Two ways',
        graph: {
          nodes: [
            { id: 'first', prompt: 'Is this a defect?', yes: 'defect', no: 'question' },
            { id: 'defect', prompt: 'Is it severe?', yes: null, no: null },
            { id: 'question', prompt: 'Is it a question?', yes: null, no: null },
          ],
        },
      }),
    );

    double.scriptResult({ text: 'NO', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });

    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    expect(run.steps.map((step) => step.nodeId)).toEqual(['first', 'question']);
  });

  it('writes the run and its steps so that they can be read back', async () => {
    const owner = await anAccount('run-persists@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    double.scriptResult({ text: 'YES', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });

    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    const found = await read.execute(new ReadWorkflowRunQuery(owner, workflow.id, run.id));

    expect(found.id).toBe(run.id);
    expect(found.state).toBe('completed');
    expect(found.steps.map((step) => step.position)).toEqual([1, 2]);
    expect(found.steps[0]?.nodeId).toBe('first');
  });

  it('records the reason a step failed and leaves the run failed', async () => {
    const owner = await anAccount('run-fails@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    double.scriptInvalidOutput('Perhaps');

    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    expect(run.state).toBe('failed');
    expect(run.steps).toHaveLength(1);
    expect(run.steps[0]?.outcome).toBe('failed');
    expect(run.steps[0]?.failureReason).toBe('ai_invalid_output');
    expect(run.steps[0]?.answer).toBeNull();
    expect(run.steps[0]?.attempts).toBe(1);
  });

  it('records a provider that could not be reached', async () => {
    const owner = await anAccount('run-unavailable@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    double.scriptUnavailable();

    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    expect(run.state).toBe('failed');
    expect(run.steps[0]?.failureReason).toBe('ai_provider_unavailable');
  });

  it('refuses a graph that could cycle and starts no run', async () => {
    const owner = await anAccount('run-cycle@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(
      new CreateWorkflowCommand(owner, { name: 'Cyclic', graph: CYCLIC_GRAPH }),
    );

    await expect(start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId))).rejects.toThrow(
      ValidationFailedError,
    );

    const counted = await dataSource.query<{ total: string }[]>('SELECT count(*) AS total FROM workflow_runs');
    expect(Number(counted[0]?.total)).toBe(0);
  });

  it('answers a workflow another account owns as one that does not exist', async () => {
    const owner = await anAccount('run-owner-one@example.com');
    const other = await anAccount('run-owner-two@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    await expect(start.execute(new StartWorkflowRunCommand(other, workflow.id, taskId))).rejects.toThrow(
      WorkflowNotFoundError,
    );
  });

  it('answers a task another account owns as one that does not exist', async () => {
    const owner = await anAccount('run-task-one@example.com');
    const other = await anAccount('run-task-two@example.com');
    const taskId = await aTask(other, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    await expect(start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId))).rejects.toThrow(
      TaskNotFoundError,
    );
  });

  it("answers another account's run as one that does not exist", async () => {
    const owner = await anAccount('run-read-one@example.com');
    const other = await anAccount('run-read-two@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));

    double.scriptResult({ text: 'YES', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });
    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    await expect(read.execute(new ReadWorkflowRunQuery(other, workflow.id, run.id))).rejects.toThrow(
      WorkflowRunNotFoundError,
    );
  });

  it('answers a run of another workflow as one that does not exist', async () => {
    const owner = await anAccount('run-other-workflow@example.com');
    const taskId = await aTask(owner, 'The title');
    const workflow = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Triage', graph: GRAPH }));
    const another = await createWorkflow.execute(new CreateWorkflowCommand(owner, { name: 'Another', graph: GRAPH }));

    double.scriptResult({ text: 'YES', usage: {} });
    double.scriptResult({ text: 'YES', usage: {} });
    const run = await start.execute(new StartWorkflowRunCommand(owner, workflow.id, taskId));

    await expect(read.execute(new ReadWorkflowRunQuery(owner, another.id, run.id))).rejects.toThrow(
      WorkflowRunNotFoundError,
    );
  });

  it('answers an identifier that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount('run-not-an-identifier@example.com');

    await expect(
      read.execute(new ReadWorkflowRunQuery(owner, 'not-an-identifier', 'not-an-identifier')),
    ).rejects.toThrow(WorkflowRunNotFoundError);
  });
});
