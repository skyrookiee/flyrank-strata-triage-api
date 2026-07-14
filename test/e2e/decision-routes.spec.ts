import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

   
                                
  
                                                                          
                                                                               
                                                                               
                                  
  
                                                                             
                                                                          
                                                     
   
process.env['AI_RATE_LIMIT_PER_MINUTE'] = '20';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const QUESTION = 'Is this a defect rather than a feature request?';
const LIMIT = 20;

interface TaskBody {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface DecisionBody {
  readonly decision: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number;
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

const application = registerTaskApplication();

describe('the decision route over HTTP', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let owner: string;
  let other: string;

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

  beforeAll(async () => {
    owner = await anAccount('decision-owner@example.com');
    other = await anAccount('decision-other@example.com');
  });

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function createTask(account: string, body: object): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send(body);

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  async function ask(account: string, taskId: string, body: object): Promise<request.Response> {
    return request(application().app.getHttpServer())
      .post(`${TASKS}/${taskId}/decisions`)
      .set('authorization', credentialOf(account))
      .send(body);
  }

  function scriptAnswers(count: number): void {
    for (let index = 0; index < count; index += 1) {
      application().provider.scriptResult({ text: 'YES', usage: {} });
    }
  }

  it('answers the question with the two words a decision may be', async () => {
    const task = await createTask(owner, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });
    application().provider.scriptResult({ text: 'YES', usage: { inputTokens: 61, outputTokens: 3 } });

    const response = await ask(owner, task.id, { question: QUESTION });

    expect(response.status).toBe(200);

    const body = response.body as DecisionBody;

    expect(Object.keys(body).sort()).toEqual([
      'decision',
      'durationMs',
      'inputTokens',
      'model',
      'outputTokens',
      'promptVersion',
    ]);
    expect(body.decision).toBe('YES');
    expect(body.promptVersion).toBe('strata-decide-node.v1');
    expect(body.inputTokens).toBe(61);
    expect(body.outputTokens).toBe(3);
  });

  it('answers NO when the provider answers NO', async () => {
    const task = await createTask(owner, {
      title: 'Rename the logo in the footer',
      description: 'A visual asset rename',
    });
    application().provider.scriptResult({ text: 'NO', usage: {} });

    const response = await ask(owner, task.id, { question: QUESTION });

    expect(response.status).toBe(200);
    expect((response.body as DecisionBody).decision).toBe('NO');
  });

  it('leaves the task exactly as it was', async () => {
    const task = await createTask(owner, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });
    application().provider.scriptResult({ text: 'YES', usage: {} });

    await ask(owner, task.id, { question: QUESTION });

    const read = await request(application().app.getHttpServer())
      .get(`${TASKS}/${task.id}`)
      .set('authorization', credentialOf(owner));

    expect(read.status).toBe(200);

    const after = read.body as TaskBody;

    expect(after.updatedAt).toBe(task.updatedAt);
    expect(after.category).toBeNull();
    expect(after.priority).toBeNull();
  });

  it('refuses an answer that is neither YES nor NO with the invalid-output code', async () => {
    const task = await createTask(owner, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });
    application().provider.scriptResult({ text: 'MAYBE', usage: {} });

    const response = await ask(owner, task.id, { question: QUESTION });

    expect(response.status).toBe(422);
    expect((response.body as ErrorBody).code).toBe('ai_invalid_output');
    expect(application().provider.requests()).toHaveLength(1);
  });

  it('refuses a body that names no question', async () => {
    const task = await createTask(owner, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });

    const response = await ask(owner, task.id, {});

    expect(response.status).toBe(400);

    const body = response.body as ErrorBody;

    expect(body.code).toBe('validation_failed');
    expect(body.details?.some((detail) => detail.field === 'question')).toBe(true);
  });

  it('refuses a task another account owns without making a provider call', async () => {
    const task = await createTask(owner, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });

    const response = await ask(other, task.id, { question: QUESTION });

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('task_not_found');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('refuses the twenty-first decision from one account inside the window', async () => {
    const account = await anAccount('decision-limited@example.com');
    const task = await createTask(account, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });
    scriptAnswers(LIMIT);

    for (let index = 0; index < LIMIT; index += 1) {
      const served = await ask(account, task.id, { question: QUESTION });

      expect(served.status).toBe(200);
    }

    const refused = await ask(account, task.id, { question: QUESTION });
    const body = refused.body as ErrorBody;

    expect(refused.status).toBe(429);
    expect(body.code).toBe('rate_limited');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(application().provider.requests()).toHaveLength(LIMIT);
  });

  it('serves a second account while the first is over its limit', async () => {
    const exhausted = await anAccount('decision-exhausted@example.com');
    const otherAccount = await anAccount('decision-other-account@example.com');
    const task = await createTask(exhausted, {
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
    });
    const otherTask = await createTask(otherAccount, {
      title: 'Rename the logo in the footer',
      description: 'A visual asset rename',
    });
    scriptAnswers(LIMIT + 1);

    for (let index = 0; index < LIMIT; index += 1) {
      await ask(exhausted, task.id, { question: QUESTION });
    }

    const refused = await ask(exhausted, task.id, { question: QUESTION });
    const served = await ask(otherAccount, otherTask.id, { question: QUESTION });

    expect(refused.status).toBe(429);
    expect(served.status).toBe(200);
    expect(application().provider.requests()).toHaveLength(LIMIT + 1);
  });
});
