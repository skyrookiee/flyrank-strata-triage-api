import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { CONFIGURATION } from '../../src/capabilities/service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { TEST_JWT_SECRET } from '../support/example-environment';
import { registerTaskApplication } from '../support/task-application';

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

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
  readonly path: string;
  readonly timestamp: string;
  readonly requestId: string;
}

const application = registerTaskApplication();

describe('the classification routes over HTTP', () => {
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
    owner = await anAccount('owner@example.com');
    other = await anAccount('other@example.com');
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

  function scriptAValidAnswer(): void {
    application().provider.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 812, outputTokens: 64 } });
  }

  describe('classifying a task', () => {
    it('answers the classification and the task it was applied to', async () => {
      const task = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
      });
      scriptAValidAnswer();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(Object.keys(envelope.classification).sort()).toEqual([
        'category',
        'confidence',
        'createdAt',
        'durationMs',
        'failureReason',
        'id',
        'inputTokens',
        'model',
        'outputTokens',
        'priority',
        'promptVersion',
        'reason',
        'repairCount',
        'status',
        'suggestedLabels',
      ]);

      expect(envelope.classification.category).toBe('bug');
      expect(envelope.classification.priority).toBe('high');
      expect(envelope.classification.status).toBe('success');
      expect(envelope.classification.repairCount).toBe(0);
      expect(envelope.classification.failureReason).toBeNull();
      expect(envelope.classification.inputTokens).toBe(812);
      expect(envelope.classification.outputTokens).toBe(64);

      const configuration = application().app.get<ServiceConfiguration>(CONFIGURATION);

      expect(envelope.classification.promptVersion).toBe('strata-classify-task.v1');
      expect(envelope.classification.model).toBe(configuration.aiProvider.model);
      expect(envelope.classification.durationMs).not.toBeNull();
      expect(envelope.classification.durationMs).toBeGreaterThanOrEqual(0);
      expect(envelope.classification.createdAt).toEqual(expect.any(String));

      expect(envelope.task.category).toBe('bug');
      expect(envelope.task.priority).toBe('high');
      expect(envelope.task.title).toBe('Checkout returns 500 on empty cart');
      expect(envelope.task.description).toBe('Reproduced on staging');
      expect(envelope.task.status).toBe('open');
      expect(new Date(envelope.task.updatedAt).getTime()).toBeGreaterThan(new Date(envelope.task.createdAt).getTime());
    });

    it('answers an unsure classification with the other category', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptResult({
        text: JSON.stringify({
          category: 'bug',
          priority: 'high',
          confidence: 0.3,
          reason: 'The cart totals endpoint dereferences a null total.',
          suggestedLabels: [],
        }),
        usage: { inputTokens: 812, outputTokens: 64 },
      });

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.classification.category).toBe('other');
      expect(envelope.classification.confidence).toBe(0.3);
      expect(envelope.classification.priority).toBe('high');
      expect(envelope.task.category).toBe('other');
    });

    it('answers a classification that needed a repair with the repaired status', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptInvalidOutput('this is not an answer');
      scriptAValidAnswer();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.classification.status).toBe('repaired');
      expect(envelope.classification.repairCount).toBe(1);
      expect(application().provider.requests()).toHaveLength(2);
    });

    it('carries no token counts when the provider sent no usage block', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptResult({ text: VALID_ANSWER, usage: {} });

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.classification.inputTokens).toBeNull();
      expect(envelope.classification.outputTokens).toBeNull();
    });

    it("leaves the task's own text alone when the request carries an override", async () => {
      const task = await createTask(owner, {
        title: 'Checkout returns 500 on empty cart',
        description: 'Reproduced on staging',
      });
      scriptAValidAnswer();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'The password reset link expires' });

      expect(response.status).toBe(200);

      const envelope = response.body as Envelope;

      expect(envelope.task.title).toBe('Checkout returns 500 on empty cart');
      expect(envelope.task.description).toBe('Reproduced on staging');
    });

    it('refuses a title of more than two hundred characters, naming the title', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner))
        .send({ title: 'x'.repeat(201) });

      expect(response.status).toBe(400);

      const body = response.body as ErrorBody;

      expect(body.code).toBe('validation_failed');
      expect(body.details?.map((detail) => detail.field)).toEqual(['title']);
      expect(application().provider.requests()).toHaveLength(0);
    });

    it('refuses a task the caller does not own and asks the provider nothing', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(other));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
      expect(application().provider.requests()).toHaveLength(0);
    });

    it('refuses an identifier that does not exist and asks the provider nothing', async () => {
      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${UNKNOWN_ID}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(404);
      expect((response.body as ErrorBody).code).toBe('task_not_found');
      expect(application().provider.requests()).toHaveLength(0);
    });
  });

  describe('the failure taxonomy', () => {
    it('answers a timeout with the provider timeout', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptTimeout();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(502);
      expect((response.body as ErrorBody).code).toBe('ai_provider_timeout');
    });

    it('answers an unavailability with the provider being unavailable', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptUnavailable();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(503);
      expect((response.body as ErrorBody).code).toBe('ai_provider_unavailable');
    });

    it('answers a rejected credential with the provider being unavailable, and not with an authentication error', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptRejectedCredential();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(503);
      expect((response.body as ErrorBody).code).toBe('ai_provider_unavailable');
    });

    it('answers a throttle with the provider being unavailable and a wait', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptThrottle(4000);

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(503);
      expect((response.body as ErrorBody).code).toBe('ai_provider_unavailable');
      expect(response.headers['retry-after']).toBe('4');
    });

    it('answers an answer that could not be validated with the invalid output', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptInvalidOutput('this is not an answer');
      application().provider.scriptInvalidOutput('this is still not an answer');

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(422);
      expect((response.body as ErrorBody).code).toBe('ai_invalid_output');
    });

    it('carries the seven members of the envelope and no detail for a failure that is not a field', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptUnavailable();

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      const body = response.body as ErrorBody;

      expect(Object.keys(body).sort()).toEqual([
        'code',
        'details',
        'message',
        'path',
        'requestId',
        'statusCode',
        'timestamp',
      ]);
      expect(body.details).toBeNull();
    });

    it('carries no provider text in the body of a failure', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      application().provider.scriptInvalidOutput('the provider said something private');
      application().provider.scriptInvalidOutput('the provider said something else private');

      const response = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.text).not.toContain('private');
      expect(response.text).not.toContain('Checkout returns 500 on empty cart');
    });
  });

  describe('reading the history', () => {
    it('answers every attempt newest first with the number of them', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      scriptAValidAnswer();
      await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      scriptAValidAnswer();
      await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      const response = await request(application().app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const history = response.body as HistoryBody;

      expect(history.total).toBe(2);
      expect(history.items).toHaveLength(2);
      expect(history.items[0]?.status).toBe('success');
    });

    it('answers a task with no attempts with an empty list', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(application().app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(200);

      const history = response.body as HistoryBody;

      expect(history.items).toEqual([]);
      expect(history.total).toBe(0);
    });

    it('refuses a task the caller does not own, exactly as an identifier that never existed', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const unowned = await request(application().app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', credentialOf(other));

      const unknown = await request(application().app.getHttpServer())
        .get(`${TASKS}/${UNKNOWN_ID}/classifications`)
        .set('authorization', credentialOf(owner));

      expect(unowned.status).toBe(404);
      expect(unknown.status).toBe(404);
      expect((unowned.body as ErrorBody).code).toBe((unknown.body as ErrorBody).code);
      expect((unowned.body as ErrorBody).message).toBe((unknown.body as ErrorBody).message);
    });
  });

  describe('the methods the routes do not answer', () => {
    it('refuses a classification with a method it does not answer', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const response = await request(application().app.getHttpServer())
        .put(`${TASKS}/${task.id}/classify`)
        .set('authorization', credentialOf(owner));

      expect(response.status).toBe(405);
      expect((response.body as ErrorBody).code).toBe('method_not_allowed');
    });
  });

  describe('the credential the request carries', () => {
    it('answers both routes with the unauthorized code when there is no token', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const classified = await request(application().app.getHttpServer()).post(`${TASKS}/${task.id}/classify`);
      const history = await request(application().app.getHttpServer()).get(`${TASKS}/${task.id}/classifications`);

      expect(classified.status).toBe(401);
      expect((classified.body as ErrorBody).code).toBe('unauthorized');
      expect(history.status).toBe(401);
      expect((history.body as ErrorBody).code).toBe('unauthorized');
      expect(application().provider.requests()).toHaveLength(0);
    });

    it('answers both routes with the unauthorized code for a malformed token', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });

      const classified = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', 'Bearer not-a-token');
      const history = await request(application().app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', 'Bearer not-a-token');

      expect(classified.status).toBe(401);
      expect((classified.body as ErrorBody).code).toBe('unauthorized');
      expect(history.status).toBe(401);
      expect((history.body as ErrorBody).code).toBe('unauthorized');
    });

    it('answers both routes with the unauthorized code for an expired token', async () => {
      const task = await createTask(owner, { title: 'Checkout returns 500 on empty cart' });
      const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
        { sub: owner, email: 'owner@example.com' },
        { algorithm: 'HS256', expiresIn: -60 },
      );

      const classified = await request(application().app.getHttpServer())
        .post(`${TASKS}/${task.id}/classify`)
        .set('authorization', `Bearer ${expired}`);
      const history = await request(application().app.getHttpServer())
        .get(`${TASKS}/${task.id}/classifications`)
        .set('authorization', `Bearer ${expired}`);

      expect(classified.status).toBe(401);
      expect((classified.body as ErrorBody).code).toBe('unauthorized');
      expect(history.status).toBe(401);
      expect((history.body as ErrorBody).code).toBe('unauthorized');
      expect(application().provider.requests()).toHaveLength(0);
    });
  });
});
