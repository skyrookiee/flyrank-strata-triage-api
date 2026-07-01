import { ensureBuilt, freePort, startService } from './compiled-service';
import type { RunningService } from './compiled-service';

describe('the service over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service.stop();
  });

  it('answers the root description with the service identity and the route groups', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      name: 'Strata API',
      version: '1.0.0',
      documentation: 'docs/openapi.json',
      routeGroups: { public: ['GET /api/v1'] },
    });
  });

  it('answers an unmatched path with the uniform envelope', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ code: 'route_not_found', statusCode: 404 });
  });

  it('answers the root with a method it does not offer with method_not_allowed', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, { method: 'POST' });

    expect(response.status).toBe(405);
    await expect(response.json()).resolves.toMatchObject({ code: 'method_not_allowed', statusCode: 405 });
  });

  it('answers a malformed body with validation_failed and names the body', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string; details: { field: string }[] };
    expect(body.code).toBe('validation_failed');
    expect(body.details[0]?.field).toBe('body');
  });
});
