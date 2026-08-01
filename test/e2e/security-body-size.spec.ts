import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { callRoute } from '../support/route-call';
import { registerTaskApplication } from '../support/task-application';

const LIMIT = 65_536;

const WRITE_ROUTES = PUBLISHED_ROUTES.filter(
  (route) => route.method === 'POST' || route.method === 'PUT' || route.method === 'PATCH',
);

const TASKS = PUBLISHED_ROUTES.find((route) => route.method === 'POST' && route.path === '/api/v1/tasks');

interface ErrorBody {
  readonly code: string;
}

function aBodyOf(bytes: number): string {
  return `{"title":"${'x'.repeat(bytes - 12)}"}`;
}

describe('the bound on the size of a body', () => {
  const started = registerTaskApplication();

  it('holds seventeen write routes', () => {
    expect(WRITE_ROUTES).toHaveLength(17);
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
    if (TASKS === undefined) {
      throw new Error('the inventory does not publish the route that creates a task');
    }

    const created = await callRoute(started().server, TASKS, {
      body: aBodyOf(LIMIT + 1),
    });
    const body = created.body as ErrorBody;

    expect(created.status).toBe(413);
    expect(body.code).toBe('payload_too_large');
    expect(body.code).not.toBe('validation_failed');
  });
});
