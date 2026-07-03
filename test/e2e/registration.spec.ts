import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

const PASSWORD = 'a-long-enough-password';

interface ErrorBody {
  code: string;
  message: string;
  details: { field: string; message: string }[] | null;
}

interface AccountBody {
  id: string;
  email: string;
  createdAt: string;
}

async function register(port: number, body: unknown): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('the registration endpoint over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service.stop();
  });

  it('answers 201 with the identifier, the address and the moment of creation', async () => {
    const response = await register(service.port, { email: 'ada@example.com', password: PASSWORD });

    expect(response.status).toBe(201);

    const body = (await response.json()) as AccountBody;
    expect(Object.keys(body).sort()).toEqual(['createdAt', 'email', 'id']);
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.email).toBe('ada@example.com');
    expect(body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('answers with no password material', async () => {
    const response = await register(service.port, { email: 'grace@example.com', password: PASSWORD });
    const body = await response.text();

    expect(body).not.toContain(PASSWORD);
    expect(body).not.toContain('password');
  });

  it('answers 409 for a second registration of the same address', async () => {
    await register(service.port, { email: 'linus@example.com', password: PASSWORD });
    const response = await register(service.port, { email: 'linus@example.com', password: PASSWORD });

    expect(response.status).toBe(409);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('email_already_registered');
    expect(body.message).toBe('An account already exists for that email address.');
  });

  it('answers 409 for the same address written in another case', async () => {
    await register(service.port, { email: 'margaret@example.com', password: PASSWORD });
    const response = await register(service.port, { email: 'MARGARET@EXAMPLE.COM', password: PASSWORD });

    expect(response.status).toBe(409);
    expect(((await response.json()) as ErrorBody).code).toBe('email_already_registered');
  });

  it('answers 400 with a detail naming the field for an address that is not an address', async () => {
    const response = await register(service.port, { email: 'not-an-address', password: PASSWORD });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toContain('email');
  });

  it('answers 400 with a detail naming the field for a short password', async () => {
    const response = await register(service.port, { email: 'ken@example.com', password: 'short' });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.details?.map((detail) => detail.field)).toContain('password');
  });

  it('answers 400 with a detail for every offending field', async () => {
    const response = await register(service.port, { email: 'not-an-address', password: 'short' });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.details?.map((detail) => detail.field).sort()).toEqual(['email', 'password']);
  });

  it('answers 400 with a detail naming a property the request does not define', async () => {
    const response = await register(service.port, { email: 'ken@example.com', password: PASSWORD, role: 'admin' });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.details?.map((detail) => detail.field)).toContain('role');
  });

  it('answers 400 with a detail naming the body for a body that is not JSON', async () => {
    const response = await register(service.port, '{not json');

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toContain('body');
  });

  it('accepts the boundary values of the password and the address', async () => {
    const response = await register(service.port, {
      email: `${'a'.repeat(308)}@example.com`,
      password: 'a'.repeat(12),
    });

    expect(response.status).toBe(201);
  });

  it('lets exactly one of two simultaneous registrations for one address succeed', async () => {
    const attempts = await Promise.all([
      register(service.port, { email: 'edsger@example.com', password: PASSWORD }),
      register(service.port, { email: 'edsger@example.com', password: PASSWORD }),
    ]);

    const statuses = attempts.map((attempt) => attempt.status).sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('answers 405 for the path under a method it does not serve', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/auth/register`);

    expect(response.status).toBe(405);
    expect(((await response.json()) as ErrorBody).code).toBe('method_not_allowed');
  });
});
