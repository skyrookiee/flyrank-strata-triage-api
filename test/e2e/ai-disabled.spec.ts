import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

process.env['AI_ENABLED'] = 'false';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const UNKNOWN_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';

interface TaskBody {
  readonly id: string;
}

interface ClassificationBody {
  readonly classification: {
    readonly category: string;
    readonly priority: string;
    readonly confidence: number;
    readonly reason: string;
    readonly model: string;
    readonly status: string;
  };
  readonly task: {
    readonly category: string | null;
    readonly priority: string | null;
  };
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

const application = registerTaskApplication();

describe('the capability switched off', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let owner: string;

  beforeAll(async () => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
    owner = (await commandBus.execute<{ id: string }>(new RegisterAccountCommand('owner@example.com', PASSWORD))).id;
  });

  beforeEach(() => {
    application().provider.reset();
  });

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'owner@example.com' }).accessToken}`;
  }

  async function createTask(): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(owner))
      .send({ title: 'A task to classify' });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  it('answers a classification with the deterministic fallback and asks the provider for nothing', async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf(owner));
    const body = response.body as ClassificationBody;

    expect(response.status).toBe(200);
    expect(body.classification.category).toBe('other');
    expect(body.classification.priority).toBe('medium');
    expect(body.classification.confidence).toBe(0);
    expect(body.classification.reason).toBe('The AI capability is disabled: no model was asked.');
    expect(body.classification.model).toBe('');
    expect(body.classification.status).toBe('success');
    expect(body.task.category).toBe('other');
    expect(body.task.priority).toBe('medium');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('records the fallback as an attempt in the history', async () => {
    const task = await createTask();

    await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf(owner));

    const response = await request(application().app.getHttpServer())
      .get(`${TASKS}/${task.id}/classifications`)
      .set('authorization', credentialOf(owner));
    const body = response.body as { items: { model: string; reason: string }[]; total: number };

    expect(response.status).toBe(200);
    expect(body.total).toBe(1);
    expect(body.items[0]?.model).toBe('');
    expect(body.items[0]?.reason).toBe('The AI capability is disabled: no model was asked.');
  });

  it('refuses a decision with the disabled code and asks the provider for nothing', async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/decisions`)
      .set('authorization', credentialOf(owner))
      .send({ question: 'Is this a defect rather than a feature request?' });
    const body = response.body as ErrorBody;

    expect(response.status).toBe(503);
    expect(body.code).toBe('ai_disabled');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('answers a classification of an identifier that does not exist with the not-found code', async () => {
    const response = await request(application().app.getHttpServer())
      .post(`${TASKS}/${UNKNOWN_ID}/classify`)
      .set('authorization', credentialOf(owner));
    const body = response.body as ErrorBody;

    expect(response.status).toBe(404);
    expect(body.code).toBe('task_not_found');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('leaves the task capability working', async () => {
    const task = await createTask();

    const listed = await request(application().app.getHttpServer())
      .get(TASKS)
      .set('authorization', credentialOf(owner));
    const items = (listed.body as { items: TaskBody[] }).items;

    expect(listed.status).toBe(200);
    expect(items.map((item) => item.id)).toContain(task.id);
  });

  it("still answers a task's classification history", async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer())
      .get(`${TASKS}/${task.id}/classifications`)
      .set('authorization', credentialOf(owner));
    const body = response.body as { items: unknown[]; total: number };

    expect(response.status).toBe(200);
    expect(body.items).toEqual([]);
    expect(body.total).toBe(0);
  });

  it('refuses an unauthenticated classification with the unauthorised code rather than the disabled one', async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer()).post(`${TASKS}/${task.id}/classify`);
    const body = response.body as ErrorBody;

    expect(response.status).toBe(401);
    expect(body.code).toBe('unauthorized');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('refuses a malformed token with the unauthorised code', async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', 'Bearer not-a-token');
    const body = response.body as ErrorBody;

    expect(response.status).toBe(401);
    expect(body.code).toBe('unauthorized');
    expect(application().provider.requests()).toHaveLength(0);
  });
});
