import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { callRoute } from '../support/route-call';
import { registerTaskApplication } from '../support/task-application';

const LIMIT = 65_536;

const WRITE_ROUTES = PUBLISHED_ROUTES.filter(
  (route) => route.method === 'POST' || route.method === 'PUT' || route.method === 'PATCH',
);

interface ErrorBody {
  readonly code: string;
}

function aBodyOf(bytes: number): string {
  return `{"title":"${'x'.repeat(bytes - 12)}"}`;
}

describe('the bound on the size of a body', () => {
  const started = registerTaskApplication();

  it('holds eleven write routes', () => {
    expect(WRITE_ROUTES).toHaveLength(11);
  });

  it('refuses every oversized body for its size', async () => {
    for (const route of WRITE_ROUTES) {
      const response = await callRoute(started().server, route, { body: aBodyOf(LIMIT + 1) });
      const body = response.body as ErrorBody;

      expect({ route: `${route.method} ${route.path}`, status: response.status }).toEqual({
        route: `${route.method} ${route.path}`,
        status: 413,
      });
      expect({ route: `${route.method} ${route.path}`, code: body.code }).toEqual({
        route: `${route.method} ${route.path}`,
        code: 'payload_too_large',
      });
    }
  });

  it('reads every body of exactly the limit', async () => {
    for (const route of WRITE_ROUTES) {
      const response = await callRoute(started().server, route, { body: aBodyOf(LIMIT) });
      const body = response.body as ErrorBody;

      expect({ route: `${route.method} ${route.path}`, status: response.status }).not.toEqual({
        route: `${route.method} ${route.path}`,
        status: 413,
      });
      expect({ route: `${route.method} ${route.path}`, code: body.code }).not.toEqual({
        route: `${route.method} ${route.path}`,
        code: 'payload_too_large',
      });
    }
  });

  it('refuses an oversized task for its size rather than for its content', async () => {
    const created = await callRoute(started().server, WRITE_ROUTES[2] as (typeof WRITE_ROUTES)[number], {
      body: aBodyOf(LIMIT + 1),
    });
    const body = created.body as ErrorBody;

    expect(created.status).toBe(413);
    expect(body.code).toBe('payload_too_large');
    expect(body.code).not.toBe('validation_failed');
  });
});
