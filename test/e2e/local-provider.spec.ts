import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { StubProvider } from '../../src/capabilities/ai-triage/provider/stub-provider';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';

interface TaskBody {
  readonly id: string;
  readonly category: string | null;
  readonly priority: string | null;
}

interface ClassificationBody {
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly status: string;
}

const application = registerTaskApplication({ provider: new StubProvider() });

describe('the service with the local provider', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let owner: string;

  beforeAll(async () => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
    owner = (await commandBus.execute<{ id: string }>(new RegisterAccountCommand('local@example.com', PASSWORD))).id;
  });

  function credentialOf(): string {
    return `Bearer ${tokens.issue({ id: owner, email: 'local@example.com' }).accessToken}`;
  }

  async function createTask(): Promise<TaskBody> {
    const response = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf())
      .send({ title: 'Checkout returns 500 on an empty cart', description: 'Reproduced on staging' });

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  it('answers a classification without asking the provider', async () => {
    const task = await createTask();

    const response = await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf());

    expect(response.status).toBe(200);

    const classification = response.body.classification as ClassificationBody;

    expect(classification.status).toBe('success');
    expect(['bug', 'feature', 'chore', 'research', 'other']).toContain(classification.category);
    expect(['low', 'medium', 'high']).toContain(classification.priority);
    expect(application().provider.requests()).toHaveLength(0);
  });

  it('applies the answer to the task', async () => {
    const task = await createTask();

    await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf());

    const read = await request(application().app.getHttpServer())
      .get(`${TASKS}/${task.id}`)
      .set('authorization', credentialOf());

    expect(read.status).toBe(200);

    const persisted = read.body as TaskBody;

    expect(persisted.category).not.toBeNull();
    expect(persisted.priority).not.toBeNull();
  });
});
