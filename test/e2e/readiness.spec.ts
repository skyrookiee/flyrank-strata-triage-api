import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

describe('the readiness endpoint over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers that the database is up against a migrated database', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/health/ready`);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      database: 'up',
      timestamp: expect.any(String),
    });
    expect(body).not.toHaveProperty('code');
    expect(body).not.toHaveProperty('requestId');
    expect(body).not.toHaveProperty('statusCode');
  });

  it('answers the same way when a malformed credential is presented', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/health/ready`, {
      headers: { authorization: 'Bearer not-a-token' },
    });
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      database: 'up',
      timestamp: expect.any(String),
    });
  });
});

describe('the readiness endpoint with the database unreachable', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort(), { DATABASE_PORT: String(await freePort()) });
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers 503 with the degraded health shape', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/health/ready`);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      status: 'degraded',
      database: 'down',
      timestamp: expect.any(String),
    });
    expect(body).not.toHaveProperty('code');
    expect(body).not.toHaveProperty('requestId');
    expect(body).not.toHaveProperty('statusCode');
  });

  it('leaves liveness answering 200, so the two questions stay distinct', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/health`);

    expect(response.status).toBe(200);
  });
});
