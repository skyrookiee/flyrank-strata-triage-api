import type { INestApplication } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { createApplication } from '../support/application';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';
import { ProviderTestingModule } from '../support/provider-testing.module';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';
const UNKNOWN_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.94,
  reason: 'The cart totals endpoint dereferences a null total.',
  suggestedLabels: ['payments', 'regression'],
});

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

interface ClassificationBody {
  readonly id: string;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly reason: string | null;
  readonly suggestedLabels: string[];
  readonly status: string;
  readonly failureReason: string | null;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
  readonly repairCount: number;
  readonly createdAt: string;
}

interface Envelope {
  readonly classification: ClassificationBody;
  readonly task: TaskBody;
}

interface HistoryBody {
  readonly items: ClassificationBody[];
  readonly total: number;
}

interface AttemptRow {
  readonly id: string;
  readonly status: string;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: string | null;
  readonly reason: string | null;
  readonly suggested_labels: string[];
  readonly failure_reason: string | null;
  readonly model: string;
  readonly prompt_version: string;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number | null;
  readonly repair_count: number;
}

describe('the classification routes against the database', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let tokens: TokenService;
  let provider: DeterministicProviderDouble;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    app = await createApplication([ProviderTestingModule]);
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    tokens = app.get(TokenService);
    provider = app.get(DeterministicProviderDouble);
    owner = await anAccount('owner@example.com');
    other = await anAccount('other@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    provider.reset();
  });

  async function anAccount(email: string): Promise<string> {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));

    return account.id;
  }

  function credentialOf(account: string): string {
    return `Bearer ${tokens.issue({ id: account, email: 'ada@example.com' }).accessToken}`;
  }

  async function createTask(account: string, body: object): Promise<TaskBody> {
    const response = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send(body);

    expect(response.status).toBe(201);

    return response.body as TaskBody;
  }

  function scriptAValidAnswer(): void {
    provider.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 812, outputTokens: 64 } });
  }

  async function attemptRows(taskId: string): Promise<AttemptRow[]> {
    return dataSource.query<AttemptRow[]>(
      'SELECT id, status, category, priority, confidence, reason, suggested_labels, failure_reason, model, prompt_version, input_tokens, output_tokens, duration_ms, repair_count FROM ai_classifications WHERE task_id = $1 ORDER BY created_at DESC, id',
      [taskId],
    );
  }

  describe('classifying a task', () => {
    it('records the attempt and applies the classification to the task', async () => {
      const task = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
      });
      scriptAValidAnswer();

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.classification.category).toBe('bug');
      expect(envelope.classification.priority).toBe('high');
      expect(envelope.classification.status).toBe('success');
      expect(envelope.classification.repairCount).toBe(0);
      expect(envelope.classification.inputTokens).toBe(812);
      expect(envelope.classification.outputTokens).toBe(64);

      expect(envelope.task.category).toBe('bug');
      expect(envelope.task.priority).toBe('high');
      expect(envelope.task.title).toBe('Checkout returns 500 on empty cart');
      expect(envelope.task.description).toBe('Reproduced on staging');
      expect(envelope.task.status).toBe('open');
      expect(new Date(envelope.task.updatedAt).getTime()).toBeGreaterThan(new Date(envelope.task.createdAt).getTime());

      const rows = await attemptRows(task.id);

      expect(rows).toHaveLength(1);
      expect(rows[0]?.status).toBe('success');
      expect(rows[0]?.category).toBe('bug');
      expect(rows[0]?.priority).toBe('high');
      expect(rows[0]?.input_tokens).toBe(812);
      expect(rows[0]?.output_tokens).toBe(64);
    });

    it('records an unsure classification as other and applies it to the task', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      provider.scriptResult({
        text: JSON.stringify({
          category: 'bug',
          priority: 'high',
          confidence: 0.3,
          reason: 'The cart totals endpoint returns a null total.',
          suggestedLabels: [],
        }),
        usage: { inputTokens: 812, outputTokens: 64 },
      });

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.classification.category).toBe('other');
      expect(envelope.classification.confidence).toBe(0.3);
      expect(envelope.task.category).toBe('other');

      const rows = await attemptRows(task.id);

      expect(rows).toHaveLength(1);
      expect(rows[0]?.status).toBe('success');
      expect(rows[0]?.category).toBe('other');
      expect(Number(rows[0]?.confidence)).toBeCloseTo(0.3);
    });

    it("classifies the supplied text and leaves the task's own text alone", async () => {
      const task = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
      });
      scriptAValidAnswer();

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'The password reset link expires' });

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.task.title).toBe('Checkout returns 500 on empty cart');
      expect(envelope.task.description).toBe('Reproduced on staging');

      const sent = provider.requests()[0];

      expect(sent?.userPrompt).toContain('The password reset link expires');
      expect(sent?.userPrompt).toContain('Reproduced on staging');
      expect(sent?.userPrompt).not.toContain('Checkout returns 500 on empty cart');
      expect(sent?.systemPrompt).not.toContain('The password reset link expires');
    });

    it("sends the task's own title and description when the body is empty", async () => {
      const task = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
      });
      scriptAValidAnswer();

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner))
        .send({});

      expect(response.status).toBe(200);

      const sent = provider.requests()[0];

      expect(sent?.userPrompt).toContain('Checkout returns 500 on empty cart');
      expect(sent?.userPrompt).toContain('Reproduced on staging');
    });

    it('refuses a task the caller does not own and asks the provider nothing', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(other));

      expect(response.status).toBe(404);
      expect(response.body.code).toBe('task_not_found');
      expect(provider.requests()).toHaveLength(0);
    });

    it('refuses an identifier that does not exist and asks the provider nothing', async () => {
      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${UNKNOWN_ID}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(404);
      expect(response.body.code).toBe('task_not_found');
      expect(provider.requests()).toHaveLength(0);
    });

    it('records a failed attempt with its class and leaves the task untouched', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      provider.scriptTimeout();

      const response = await request(app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.body.code).toBe('ai_provider_timeout');
      expect(response.status).toBe(504);

      const rows = await attemptRows(task.id);

      expect(rows).toHaveLength(1);
      expect(rows[0]?.status).toBe('failed');
      expect(rows[0]?.failure_reason).toBe('timeout');
      expect(rows[0]?.category).toBeNull();
      expect(rows[0]?.priority).toBeNull();

      const stored = await request(app.getHttpServer())
        .get(`${TASKS}/${task.id}`)
        .set('authorization', credentialOf(owner));

      expect(stored.status).toBe(200);
      expect((stored.body as TaskBody).category).toBeNull();
      expect((stored.body as TaskBody).priority).toBeNull();
    });
  });

  describe('reading the history', () => {
    it('answers every attempt newest first with the number of them', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      scriptAValidAnswer();
      await request(app.getHttpServer()).post(`${TASKS}/${task.id}/classify`).set('authorization', credentialOf(owner));

      scriptAValidAnswer();
      await request(app.getHttpServer()).post(`${TASKS}/${task.id}/classify`).set('authorization', credentialOf(owner));

      provider.scriptTimeout();
      await request(app.getHttpServer()).post(`${TASKS}/${task.id}/classify`).set('authorization', credentialOf(owner));

      const response = await request(app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const history = response.body as HistoryBody;

      expect(history.total).toBe(3);
      expect(history.items).toHaveLength(3);
      expect(history.items[0]?.status).toBe('failed');
      expect(history.items[0]?.failureReason).toBe('timeout');
      expect(history.items[0]?.category).toBeNull();
      expect(history.items[0]?.priority).toBeNull();
      expect(history.items[0]?.confidence).toBeNull();
      expect(history.items[0]?.reason).toBeNull();
      expect(history.items[0]?.suggestedLabels).toEqual([]);
      expect(history.items[0]?.durationMs).not.toBeNull();
      expect(history.items[1]?.status).toBe('success');
      expect(history.items[2]?.status).toBe('success');
    });

    it('answers an empty history with a total of none', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const history = response.body as HistoryBody;

      expect(history.items).toEqual([]);
      expect(history.total).toBe(0);
    });

    it('refuses a task the caller does not own, exactly as an identifier that never existed', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const unowned = await request(app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(other));

      const unknown = await request(app.getHttpServer())
        .get(`${TASKS}/${UNKNOWN_ID}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(unowned.status).toBe(404);
      expect(unknown.status).toBe(404);
      expect(unowned.body.code).toBe(unknown.body.code);
      expect(unowned.body.message).toBe(unknown.body.message);
    });
  });
});
