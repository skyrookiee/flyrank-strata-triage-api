import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { WorkflowRunProcessor } from '../../src/capabilities/task-management/workflows/workflow-run-processor';
import { registerTaskApplication } from '../support/task-application';

                                                                           
                                                                             
                                                        
process.env['WORKFLOW_RUN_SYNC_MAX_NODES'] = '0';
process.env['WORKER_ENABLED'] = 'false';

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
}

interface RunBody {
  readonly id: string;
  readonly state: string;
  readonly steps: readonly StepBody[];
}

interface UsageBody {
  readonly totals: { readonly attempts: number };
  readonly kinds: { readonly decisions: { readonly attempts: number } };
}

function aGraph(): object {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

const application = registerTaskApplication();

describe('a workflow run the worker executes', () => {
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
      new RegisterAccountCommand(`async-run-owner-${counter}@example.com`, PASSWORD),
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
      .send({ title: 'A task the worker classifies' });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  async function createWorkflow(account: string): Promise<WorkflowBody> {
    const response = await request(application().app.getHttpServer())
      .post(WORKFLOWS)
      .set('authorization', credentialOf(account))
      .send({ name: 'The async workflow', graph: aGraph() });

    expect(response.status).toBe(201);

    return response.body as WorkflowBody;
  }

  it('admits the run at once, and the worker finishes it later', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner);

    application().provider.scriptResult({ text: 'YES', usage: {} });
    application().provider.scriptResult({ text: 'NO', usage: {} });

    const admitted = await request(application().app.getHttpServer())
      .post(`${WORKFLOWS}/${workflow.id}/runs`)
      .set('authorization', credentialOf(owner))
      .send({ taskId: task.id });

    expect(admitted.status).toBe(202);
    expect(admitted.headers['location']).toBe(`/api/v1/workflows/${workflow.id}/runs/${(admitted.body as RunBody).id}`);
    expect(admitted.headers['retry-after']).toBe('1');

    const pending = admitted.body as RunBody;
    expect(pending.state).toBe('pending');
    expect(pending.steps).toHaveLength(0);
    expect(application().provider.requests()).toHaveLength(0);

                                                                              
                                                                              
                                                                   
    await application().app.get(WorkflowRunProcessor).execute(pending.id);

    const done = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${workflow.id}/runs/${pending.id}`)
      .set('authorization', credentialOf(owner));

    expect(done.status).toBe(200);

    const finished = done.body as RunBody;
    expect(finished.state).toBe('completed');
    expect(finished.steps.map((step) => step.nodeId)).toEqual(['first', 'second']);
    expect(finished.steps.map((step) => step.answer)).toEqual(['YES', 'NO']);

    const usage = await request(application().app.getHttpServer()).get(USAGE).set('authorization', credentialOf(owner));
    const usageBody = usage.body as UsageBody;

    expect(usageBody.totals.attempts).toBe(2);
    expect(usageBody.kinds.decisions.attempts).toBe(2);
  });

  it('resumes a run from the step a crashed attempt recorded', async () => {
    const owner = await anAccount();
    const task = await createTask(owner);
    const workflow = await createWorkflow(owner);

    application().provider.scriptResult({ text: 'NO', usage: {} });

    const admitted = await request(application().app.getHttpServer())
      .post(`${WORKFLOWS}/${workflow.id}/runs`)
      .set('authorization', credentialOf(owner))
      .send({ taskId: task.id });

    expect(admitted.status).toBe(202);

    const { id } = admitted.body as RunBody;
    const dataSource = application().app.get(DataSource);

    await dataSource.query(
      `INSERT INTO workflow_run_steps (run_id, position, node_id, answer, outcome, failure_reason, elapsed_ms, attempts) VALUES ($1, 1, 'first', 'YES', 'completed', NULL, 10, 1)`,
      [id],
    );

    await application().app.get(WorkflowRunProcessor).execute(id);

    const done = await request(application().app.getHttpServer())
      .get(`${WORKFLOWS}/${workflow.id}/runs/${id}`)
      .set('authorization', credentialOf(owner));

    const finished = done.body as RunBody;
    expect(finished.state).toBe('completed');
    expect(finished.steps.map((step) => step.nodeId)).toEqual(['first', 'second']);
    expect(finished.steps.map((step) => step.answer)).toEqual(['YES', 'NO']);
    expect(application().provider.requests()).toHaveLength(1);
  });
});
