import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const WORKFLOWS = '/api/v1/workflows';
const USAGE = '/api/v1/ai/usage';

interface TaskBody {
  readonly id: string;
}

interface WorkflowBody {
  readonly id: string;
}

interface StepBody {
  readonly position: number;
  readonly nodeId: string;
  readonly answer: string | null;
  readonly outcome: string;
  readonly failureReason: string | null;
  readonly elapsedMs: number;
  readonly attempts: number;
}

interface RunBody {
  readonly id: string;
  readonly workflowId: string;
  readonly taskId: string;
  readonly state: string;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly steps: readonly StepBody[];
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

interface UsageBody {
  readonly totals: { readonly attempts: number };
  readonly kinds: { readonly decisions: { readonly attempts: number; readonly succeeded: number } };
}

function aGraph(): object {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

function aCyclicGraph(): object {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: 'third', no: 'third' },
      { id: 'third', prompt: 'Is it urgent?', yes: 'second', no: 'second' },
      { id: 'end', prompt: 'Is it closed?', yes: null, no: null },
    ],
  };
}

const application = registerTaskApplication();

describe('the run routes over HTTP', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let counter = 0;

  beforeAll(() => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
  });

  beforeEach(() => {
    application().provider.reset();
  });

  async function anAccount(): Promise<string> {
    counter += 1;
    const account = await commandBus.execute<{ id: string }>(
      new RegisterAccountCommand(`run-owner-${counter}@example.com`, PASSWORD),
    );

    return account.id;
  }

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function createTask(account: string): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send({ title: 'Checkout returns 500 on an empty cart', description: 'Reproduced on staging' });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  async function createWorkflow(account: string, graph: object): Promise<WorkflowBody> {
    const response = await request(application().app.getHttpServer())
      .post(WORKFLOWS)
      .set('authorization', credentialOf(account))
      .send({ name: 'The triage workflow', graph });

    expect(response.status).toBe(201);

    return response.body as WorkflowBody;
  }

  async function startRun(account: string, workflowId: string, body: object): Promise<request.Response> {
    return request(application().app.getHttpServer())
      .post(`${WORKFLOWS}/${workflowId}/runs`)
      .set('authorization', credentialOf(account))
      .send(body);
  }

  it('answers with the run and the steps it took', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    application().provider.scriptResult({ text: 'YES', usage: {} });
    application().provider.scriptResult({ text: 'YES', usage: {} });

    const response = await startRun(owner, workflow.id, { taskId: task.id });

    expect(response.status).toBe(202);

    const body = response.body as RunBody;

    expect(Object.keys(body).sort()).toEqual([
      'finishedAt',
      'id',
      'startedAt',
      'state',
      'steps',
      'taskId',
      'workflowId',
    ]);
    expect(body.state).toBe('completed');
    expect(body.workflowId).toBe(workflow.id);
    expect(body.taskId).toBe(task.id);
    expect(body.steps).toHaveLength(2);
    expect(body.steps[0]?.nodeId).toBe('first');
    expect(body.steps[0]?.answer).toBe('YES');
    expect(body.steps[0]?.outcome).toBe('completed');
    expect(body.steps[1]?.nodeId).toBe('second');
    expect(body.steps[1]?.position).toBe(2);
  });

  it('counts the decisions of the run in the usage of the account', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    application().provider.scriptResult({ text: 'YES', usage: {} });
    application().provider.scriptResult({ text: 'NO', usage: {} });

    const run = await startRun(owner, workflow.id, { taskId: task.id });

    expect(run.status).toBe(202);

    const usage = await request(application().app.getHttpServer()).get(USAGE).set('authorization', credentialOf(owner));
    const body = usage.body as UsageBody;

    expect(usage.status).toBe(200);
    expect(body.totals.attempts).toBe(2);
    expect(body.kinds.decisions.attempts).toBe(2);
    expect(body.kinds.decisions.succeeded).toBe(2);
  });

  it('follows the edge the answer selects', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'defect', no: 'question' },
        { id: 'defect', prompt: 'Is it severe?', yes: null, no: null },
        { id: 'question', prompt: 'Is it a question?', yes: null, no: null },
      ],
    });

    application().provider.scriptResult({ text: 'NO', usage: {} });
    application().provider.scriptResult({ text: 'YES', usage: {} });

    const response = await startRun(owner, workflow.id, { taskId: task.id });

    expect(response.status).toBe(202);
    expect((response.body as RunBody).steps.map((step) => step.nodeId)).toEqual(['first', 'question']);
  });

  it('records the failure of a step whose answer was not one of the two words', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    application().provider.scriptInvalidOutput('Perhaps');

    const response = await startRun(owner, workflow.id, { taskId: task.id });

    expect(response.status).toBe(202);

    const body = response.body as RunBody;

    expect(body.state).toBe('failed');
    expect(body.steps).toHaveLength(1);
    expect(body.steps[0]?.outcome).toBe('failed');
    expect(body.steps[0]?.failureReason).toBe('ai_invalid_output');
    expect(body.steps[0]?.answer).toBeNull();
    expect(body.steps[0]?.attempts).toBe(1);
  });

  it('reads the run back', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    application().provider.scriptResult({ text: 'YES', usage: {} });
    application().provider.scriptResult({ text: 'YES', usage: {} });

    const started = await startRun(owner, workflow.id, { taskId: task.id });
    const run = started.body as RunBody;

    const response = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${workflow.id}/runs/${run.id}`)
      .set('authorization', credentialOf(owner));

    expect(response.status).toBe(200);
    expect(response.body).toEqual(run);
  });

  it('refuses a graph that could send the run in circles', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aCyclicGraph());

    const response = await startRun(owner, workflow.id, { taskId: task.id });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('refuses a request that names no task', async () => {
    const owner = await anAccount();
    const workflow = await createWorkflow(owner, aGraph());

    const response = await startRun(owner, workflow.id, {});

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('answers a workflow another account owns as one that does not exist', async () => {
    const owner = await anAccount();
    const other = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    const response = await startRun(other, workflow.id, { taskId: task.id });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('workflow_not_found');
  });

  it('answers a task another account owns as one that does not exist', async () => {
    const owner = await anAccount();
    const other = await anAccount();
    const task = await createTask(other);
    const workflow = await createWorkflow(owner, aGraph());

    const response = await startRun(owner, workflow.id, { taskId: task.id });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('task_not_found');
  });

  it("answers another account's run as one that does not exist", async () => {
    const owner = await anAccount();
    const other = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    application().provider.scriptResult({ text: 'YES', usage: {} });
    application().provider.scriptResult({ text: 'YES', usage: {} });
    const started = await startRun(owner, workflow.id, { taskId: task.id });
    const run = started.body as RunBody;

    const response = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${workflow.id}/runs/${run.id}`)
      .set('authorization', credentialOf(other));

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('workflow_run_not_found');
  });

  it('refuses a run that carries no token', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    const response = await request(application().app.getHttpServer())
      .post(`${WORKFLOWS}/${workflow.id}/runs`)
      .send({ taskId: task.id });

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).code).toBe('unauthorized');
  });

  it('answers a workflow that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount();

    const response = await startRun(owner, 'not-an-identifier', { taskId: 'not-an-identifier' });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('workflow_not_found');
  });

  it('answers a task that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount();
    const workflow = await createWorkflow(owner, aGraph());

    const response = await startRun(owner, workflow.id, { taskId: 'not-an-identifier' });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('task_not_found');
  });

  it('answers a task that does not exist as one that does not exist', async () => {
    const owner = await anAccount();
    const workflow = await createWorkflow(owner, aGraph());

    const response = await startRun(owner, workflow.id, { taskId: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f' });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('task_not_found');
  });

  it('answers a run that is not an identifier as one that does not exist', async () => {
    const owner = await anAccount();
    const workflow = await createWorkflow(owner, aGraph());

    const response = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${workflow.id}/runs/not-an-identifier`)
      .set('authorization', credentialOf(owner));

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('workflow_run_not_found');
  });

  it('records the reason the provider failed each way', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner, aGraph());

    const failures: { readonly script: () => void; readonly reason: string }[] = [
      { script: () => application().provider.scriptTimeout(), reason: 'ai_provider_timeout' },
      { script: () => application().provider.scriptUnavailable(), reason: 'ai_provider_unavailable' },
      { script: () => application().provider.scriptThrottle(), reason: 'ai_provider_unavailable' },
      { script: () => application().provider.scriptRejectedCredential(), reason: 'ai_provider_unavailable' },
    ];

    for (const failure of failures) {
      failure.script();

      const response = await startRun(owner, workflow.id, { taskId: task.id });
      const body = response.body as RunBody;

      expect({ status: response.status, state: body.state }).toEqual({ status: 202, state: 'failed' });
      expect(body.steps[0]?.failureReason).toBe(failure.reason);
      expect(body.steps[0]?.outcome).toBe('failed');
    }
  });
});
