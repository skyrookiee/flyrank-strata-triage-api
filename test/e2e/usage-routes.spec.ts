import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';
import { TEST_JWT_SECRET } from '../support/example-environment';

const PASSWORD = 'a-long-enough-password';
const USAGE = '/api/v1/ai/usage';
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

interface TotalsBody {
  readonly totals: Record<string, number>;
  readonly kinds: {
    readonly classifications: Record<string, number>;
    readonly decisions: Record<string, number>;
  };
  readonly period: { readonly from: string; readonly to: string };
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly details: { field: string; message: string }[] | null;
}

const application = registerTaskApplication();

describe('the usage endpoint', () => {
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

  async function aClassifiedTask(account: string): Promise<TaskBody> {
    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credentialOf(account))
      .send({ title: 'A task to classify' });
    const task = created.body as TaskBody;

    application().provider.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 812, outputTokens: 64 } });

    const classified = await request(application().app.getHttpServer())
      .post(`${TASKS}/${task.id}/classify`)
      .set('authorization', credentialOf(account));

    expect(classified.status).toBe(200);

    return task;
  }

  it('answers the totals and the period they cover', async () => {
    const account = await anAccount('usage-default@example.com');
    await aClassifiedTask(account);

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(account));
    const body = response.body as TotalsBody;

    expect(response.status).toBe(200);
    expect(body.totals.attempts).toBe(1);
    expect(body.totals.succeeded).toBe(1);
    expect(body.totals.repaired).toBe(0);
    expect(body.totals.failed).toBe(0);
    expect(body.totals.inputTokens).toBe(812);
    expect(body.totals.outputTokens).toBe(64);
    expect(body.totals.repairRate).toBe(0);
  });

  it('carries exactly the totals and the period', async () => {
    const account = await anAccount('usage-members@example.com');

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(account));
    const body = response.body as TotalsBody;

    expect(Object.keys(body).sort()).toEqual(['kinds', 'period', 'totals']);
    expect(Object.keys(body.kinds).sort()).toEqual(['classifications', 'decisions']);
    expect(Object.keys(body.totals).sort()).toEqual([
      'attempts',
      'avgDurationMs',
      'failed',
      'inputTokens',
      'inputTokensPerThousand',
      'outputTokens',
      'outputTokensPerThousand',
      'p95DurationMs',
      'repairRate',
      'repaired',
      'succeeded',
      'totalTokensPerThousand',
    ]);
    expect(Object.keys(body.period).sort()).toEqual(['from', 'to']);
  });

  it('covers the thirty days that end at the request when no period was asked for', async () => {
    const account = await anAccount('usage-period@example.com');
    const before = Date.now();

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(account));
    const body = response.body as TotalsBody;
    const after = Date.now();

    const to = new Date(body.period.to).getTime();
    const from = new Date(body.period.from).getTime();

    expect(to).toBeGreaterThanOrEqual(before);
    expect(to).toBeLessThanOrEqual(after);
    expect(to - from).toBe(30 * 24 * 60 * 60 * 1000);
    expect(body.period.to).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('reports exactly the period the caller asked for', async () => {
    const account = await anAccount('usage-explicit@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${USAGE}?from=2026-10-01T00:00:00.000Z&to=2026-10-25T09:20:00.000Z`)
      .set('authorization', credentialOf(account));
    const body = response.body as TotalsBody;

    expect(response.status).toBe(200);
    expect(body.period.from).toBe('2026-10-01T00:00:00.000Z');
    expect(body.period.to).toBe('2026-10-25T09:20:00.000Z');
  });

  it('answers each account with its own totals', async () => {
    const ada = await anAccount('ada@example.com');
    const grace = await anAccount('grace@example.com');

    await aClassifiedTask(ada);
    await aClassifiedTask(ada);
    await aClassifiedTask(grace);

    const adaUsage = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(ada));
    const graceUsage = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(grace));

    expect((adaUsage.body as TotalsBody).totals.attempts).toBe(2);
    expect((graceUsage.body as TotalsBody).totals.attempts).toBe(1);
  });

  it('answers an account with no attempt with zeroed totals', async () => {
    const account = await anAccount('usage-none@example.com');

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(account));
    const body = response.body as TotalsBody;

    expect(response.status).toBe(200);
    expect(body.totals.attempts).toBe(0);
    expect(body.totals.repairRate).toBe(0);
  });

  it('refuses a bound that is not a timestamp and names it', async () => {
    const account = await anAccount('usage-malformed@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${USAGE}?from=yesterday`)
      .set('authorization', credentialOf(account));
    const body = response.body as ErrorBody;

    expect(response.status).toBe(400);
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toEqual(['from']);
  });

  it('refuses an upper bound that is not a timestamp and names it', async () => {
    const account = await anAccount('usage-malformed-to@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${USAGE}?to=not-a-timestamp`)
      .set('authorization', credentialOf(account));
    const body = response.body as ErrorBody;

    expect(response.status).toBe(400);
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toEqual(['to']);
  });

  it('refuses an unknown parameter and names it', async () => {
    const account = await anAccount('usage-unknown@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${USAGE}?ownerId=${account}`)
      .set('authorization', credentialOf(account));
    const body = response.body as ErrorBody;

    expect(response.status).toBe(400);
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toEqual(['ownerId']);
  });

  it('refuses a window whose lower bound is not earlier than its upper bound', async () => {
    const account = await anAccount('usage-inconsistent@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${USAGE}?from=2026-10-25T00:00:00.000Z&to=2026-10-01T00:00:00.000Z`)
      .set('authorization', credentialOf(account));
    const body = response.body as ErrorBody;

    expect(response.status).toBe(400);
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toEqual(['from']);
  });

  it('refuses a request with no credential', async () => {
    const response = await request(application().app.getHttpServer()).get(USAGE);
    const body = response.body as ErrorBody;

    expect(response.status).toBe(401);
    expect(body.code).toBe('unauthorized');
  });

  it('refuses a malformed token', async () => {
    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', 'Bearer not-a-token');
    const body = response.body as ErrorBody;

    expect(response.status).toBe(401);
    expect(body.code).toBe('unauthorized');
  });

  it('refuses an expired token', async () => {
    const account = await anAccount('usage-expired@example.com');
    const expired = new JwtService({ secret: TEST_JWT_SECRET }).sign(
      { sub: account, email: 'ada@example.com' },
      { algorithm: 'HS256', expiresIn: -60 },
    );

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', `Bearer ${expired}`);
    const body = response.body as ErrorBody;

    expect(response.status).toBe(401);
    expect(body.code).toBe('unauthorized');
  });

  it('makes no provider request while it reports the recorded attempts', async () => {
    const account = await anAccount('usage-no-provider@example.com');
    await aClassifiedTask(account);
    application().provider.reset();

    const response = await request(application().app.getHttpServer())
      .get(USAGE)
      .set('authorization', credentialOf(account));

    expect(response.status).toBe(200);
    expect(application().provider.requests()).toHaveLength(0);
  });
});
