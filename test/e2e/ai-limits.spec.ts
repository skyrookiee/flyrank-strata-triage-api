import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

process.env['AI_RATE_LIMIT_PER_MINUTE'] = '20';
process.env['AI_MAX_CONCURRENCY'] = '4';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const LIMIT = 20;

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.94,
  reason: 'The cart totals endpoint dereferences a null total.',
  suggestedLabels: ['payments'],
});

interface TaskBody {
  readonly id: string;
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly details: { field: string; message: string }[] | null;
}

const application = registerTaskApplication();

describe('the limits that bound the capability', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;

  beforeAll(() => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
  });

  beforeEach(() => {
    application().provider.reset();
  });

  async function anAccount(email: string): Promise<string> {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));

    return account.id;
  }

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function createTask(account: string): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send({ title: 'A task to classify' });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  function scriptAnswers(count: number, delayMs?: number): void {
    for (let index = 0; index < count; index += 1) {
      application().provider.scriptResult({ text: VALID_ANSWER, usage: {} }, delayMs);
    }
  }

  function classify(task: TaskBody, account: string): request.Test {
    return request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf(account));
  }

  async function attemptRows(): Promise<number> {
    const rows = await application()
      .app.get(DataSource)
      .query<{ count: string }[]>('SELECT count(*)::text AS count FROM ai_classifications');

    return Number(rows[0]?.count ?? '0');
  }

  it('keeps at most four provider calls in flight when five classifications start together', async () => {
    const account = await anAccount('ceiling@example.com');
    const task = await createTask(account);
    scriptAnswers(5, 100);

    const responses = await Promise.all([
      classify(task, account),
      classify(task, account),
      classify(task, account),
      classify(task, account),
      classify(task, account),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect(application().provider.maximumConcurrency()).toBe(4);
    expect(application().provider.requests()).toHaveLength(5);
    expect(await attemptRows()).toBe(5);
  });

  it('asks the provider exactly once for one classification', async () => {
    const account = await anAccount('one-call@example.com');
    const task = await createTask(account);
    scriptAnswers(1);

    const response = await classify(task, account);

    expect(response.status).toBe(200);
    expect(application().provider.requests()).toHaveLength(1);
  });

  it('refuses the twenty-first request from one account inside the window', async () => {
    const account = await anAccount('limited@example.com');
    const task = await createTask(account);
    scriptAnswers(LIMIT);
    const before = await attemptRows();

    for (let index = 0; index < LIMIT; index += 1) {
      const response = await classify(task, account);

      expect(response.status).toBe(200);
    }

    const refused = await classify(task, account);
    const body = refused.body as ErrorBody;

    expect(refused.status).toBe(429);
    expect(body.code).toBe('rate_limited');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(application().provider.requests()).toHaveLength(LIMIT);
    expect(await attemptRows()).toBe(before + LIMIT);
  });

  it('serves a second account while the first is over its limit', async () => {
    const exhausted = await anAccount('exhausted@example.com');
    const other = await anAccount('other@example.com');
    const task = await createTask(exhausted);
    const otherTask = await createTask(other);
    scriptAnswers(LIMIT + 1);

    for (let index = 0; index < LIMIT; index += 1) {
      await classify(task, exhausted);
    }

    const refused = await classify(task, exhausted);
    const served = await classify(otherTask, other);

    expect(refused.status).toBe(429);
    expect(served.status).toBe(200);
    expect(application().provider.requests()).toHaveLength(LIMIT + 1);
  });

  it("refuses another account's task before the limit is consumed", async () => {
    const account = await anAccount('cross-owner@example.com');
    const other = await anAccount('the-owner@example.com');
    const otherTask = await createTask(other);
    scriptAnswers(LIMIT);

    for (let index = 0; index < LIMIT; index += 1) {
      await classify(otherTask, other);
    }

    const response = await classify(otherTask, account);
    const body = response.body as ErrorBody;

    expect(response.status).toBe(404);
    expect(body.code).toBe('task_not_found');
    expect(application().provider.requests()).toHaveLength(LIMIT);
  });
});
