import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';
import { TEST_JWT_SECRET } from '../support/example-environment';

const PASSWORD = 'a-long-enough-password';

interface TokenBody {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details: { field: string; message: string }[] | null;
  path: string;
  timestamp: string;
  requestId: string;
}

async function register(port: number, email: string, password = PASSWORD): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

async function login(port: number, body: unknown): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function claimsOf(token: string): Record<string, unknown> {
  const payload = token.split('.')[1] ?? '';

  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('the login endpoint over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service.stop();
  });

  it('answers 200 with the token, its type and its lifetime', async () => {
    await register(service.port, 'ada@example.com');

    const response = await login(service.port, { email: 'ada@example.com', password: PASSWORD });

    expect(response.status).toBe(200);

    const body = (await response.json()) as TokenBody;
    expect(Object.keys(body).sort()).toEqual(['accessToken', 'expiresIn', 'tokenType']);
    expect(body.tokenType).toBe('Bearer');
    expect(body.expiresIn).toBe(900);
    expect(body.accessToken.split('.')).toHaveLength(3);
  });

  it('issues a token whose subject is the account identifier', async () => {
    const created = (await (await register(service.port, 'grace@example.com')).json()) as { id: string };

    const body = (await (
      await login(service.port, { email: 'grace@example.com', password: PASSWORD })
    ).json()) as TokenBody;

    expect(claimsOf(body.accessToken)['sub']).toBe(created.id);
  });

  it('issues a token that carries the subject, the address and the time claims and nothing else', async () => {
    const body = (await (
      await login(service.port, { email: 'grace@example.com', password: PASSWORD })
    ).json()) as TokenBody;

    expect(Object.keys(claimsOf(body.accessToken)).sort()).toEqual(['email', 'exp', 'iat', 'sub']);
  });

  it('issues a token that expires exactly one lifetime after it was issued', async () => {
    const body = (await (
      await login(service.port, { email: 'grace@example.com', password: PASSWORD })
    ).json()) as TokenBody;
    const claims = claimsOf(body.accessToken);

    expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(900);
  });

  it('answers 401 with the invalid-credentials code for a wrong password', async () => {
    await register(service.port, 'linus@example.com');

    const response = await login(service.port, { email: 'linus@example.com', password: 'a-different-password' });

    expect(response.status).toBe(401);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('invalid_credentials');
    expect(body.message).toBe('Invalid email or password.');
  });

  it('answers an unknown address exactly as it answers a wrong password', async () => {
    await register(service.port, 'margaret@example.com');

    const wrongPassword = (await (
      await login(service.port, { email: 'margaret@example.com', password: 'a-different-password' })
    ).json()) as ErrorBody;
    const unknownAddress = (await (
      await login(service.port, { email: 'nobody@example.com', password: PASSWORD })
    ).json()) as ErrorBody;

    const withoutRequestIdentity = (body: ErrorBody): Record<string, unknown> =>
      Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'requestId' && key !== 'timestamp'));

    expect(withoutRequestIdentity(wrongPassword)).toEqual(withoutRequestIdentity(unknownAddress));
    expect(wrongPassword.requestId).not.toBe(unknownAddress.requestId);
  });

  it('answers 400 with a detail naming the field for an address that is not an address', async () => {
    const response = await login(service.port, { email: 'not-an-address', password: PASSWORD });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('validation_failed');
    expect(body.details?.map((detail) => detail.field)).toContain('email');
  });

  it('answers 400 with a detail naming a property the request does not define', async () => {
    const response = await login(service.port, { email: 'ken@example.com', password: PASSWORD, role: 'admin' });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.details?.map((detail) => detail.field)).toContain('role');
  });

  it('answers 400 with a detail naming the field for a body with no password', async () => {
    const response = await login(service.port, { email: 'ken@example.com' });

    expect(response.status).toBe(400);

    const body = (await response.json()) as ErrorBody;
    expect(body.details?.map((detail) => detail.field)).toContain('password');
  });

  it('puts neither the submitted password nor the signing secret into a response body', async () => {
    await register(service.port, 'edsger@example.com');

    const bodies = [
      await (await login(service.port, { email: 'edsger@example.com', password: PASSWORD })).text(),
      await (await login(service.port, { email: 'edsger@example.com', password: 'a-different-password' })).text(),
      await (await login(service.port, { email: 'not-an-address', password: PASSWORD })).text(),
    ];

    for (const body of bodies) {
      expect(body).not.toContain(PASSWORD);
      expect(body).not.toContain('a-different-password');
      expect(body).not.toContain(TEST_JWT_SECRET);
    }
  });
});

describe('the login endpoint with the database unreachable', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort(), { DATABASE_PORT: String(await freePort()) });
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers 500 with the internal-error code and no connection detail', async () => {
    const response = await login(service.port, { email: 'ada@example.com', password: PASSWORD });

    expect(response.status).toBe(500);

    const body = (await response.json()) as ErrorBody;
    expect(body.code).toBe('internal_error');
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
    expect(JSON.stringify(body)).not.toContain('127.0.0.1');
  });
});
