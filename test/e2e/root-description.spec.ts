import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

describe('the service over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers the root description with the service identity and the route groups', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      name: 'Strata API',
      version: '1.1.5',
      documentation: 'docs/openapi.json',
      routeGroups: {
        public: ['GET /api/v1', 'GET /api/v1/health', 'GET /api/v1/health/ready', 'GET /api/v1/ops'],
        authentication: [
          'POST /api/v1/auth/register',
          'POST /api/v1/auth/login',
          'GET /api/v1/auth/me',
          'POST /api/v1/auth/refresh',
          'POST /api/v1/auth/logout',
          'POST /api/v1/auth/logout-all',
          'GET /api/v1/public/info',
          'GET /api/v1/protected/profile',
        ],
        tasks: [
          'GET /api/v1/tasks',
          'POST /api/v1/tasks',
          'GET /api/v1/tasks/{id}',
          'PATCH /api/v1/tasks/{id}',
          'PUT /api/v1/tasks/{id}',
          'DELETE /api/v1/tasks/{id}',
        ],
        triage: [
          'POST /api/v1/tasks/{id}/classify',
          'POST /api/v1/tasks/{id}/decisions',
          'GET /api/v1/tasks/{id}/classifications',
          'GET /api/v1/ai/usage',
        ],
        workflows: [
          'GET /api/v1/workflows',
          'POST /api/v1/workflows',
          'GET /api/v1/workflows/{id}',
          'PUT /api/v1/workflows/{id}',
          'POST /api/v1/workflows/{id}/runs',
          'GET /api/v1/workflows/{id}/runs/{runId}',
        ],
        reports: ['POST /api/v1/reports', 'GET /api/v1/reports/{id}/file'],
        jobs: ['POST /api/v1/jobs', 'GET /api/v1/jobs/{id}'],
      },
    });
  });

  it('answers the root description with the same body every time', async () => {
    const first = await fetch(`http://127.0.0.1:${service.port}/api/v1`);
    const second = await fetch(`http://127.0.0.1:${service.port}/api/v1`);

    expect(await first.json()).toEqual(await second.json());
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
