import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

   
                                         
  
                                                                             
                                                                               
                                                
  
                                                                             
                                                                          
                                                               
   
process.env['AI_MAX_INPUT_TOKENS'] = '1500';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';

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
}

const application = registerTaskApplication();

describe('the bound on what a request may carry', () => {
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

  async function createTask(account: string, description?: string): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send(description === undefined ? { title: 'A task to classify' } : { title: 'A task to classify', description });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  function classify(task: TaskBody, account: string): request.Test {
    return request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf(account));
  }

  it('sends a request that is inside the bound', async () => {
    const account = await anAccount('inside@example.com');
    const task = await createTask(account);
    application().provider.scriptResult({ text: VALID_ANSWER, usage: {} });

    const response = await classify(task, account);

    expect(response.status).toBe(200);
    expect(application().provider.requests()).toHaveLength(1);
  });

  it('refuses a request that is over the bound without asking the provider', async () => {
    const account = await anAccount('outside@example.com');
    const task = await createTask(account, 'a'.repeat(4000));

    const response = await classify(task, account);
    const body = response.body as ErrorBody;

    expect(response.status).toBe(422);
    expect(body.code).toBe('ai_request_too_large');
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('leaves the task unchanged when the request is refused', async () => {
    const account = await anAccount('unchanged@example.com');
    const task = await createTask(account, 'b'.repeat(4000));

    await classify(task, account);

    const response = await request(application().app.getHttpServer())
      .get(`${TASKS}/${task.id}`)
      .set('authorization', credentialOf(account));

    expect(response.status).toBe(200);
    expect((response.body as { status: string }).status).toBe('open');
  });
});
