import request from 'supertest';
import type { Server } from 'node:http';
import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { callRoute } from '../support/route-call';
import { registerTaskApplication } from '../support/task-application';

const ORIGIN = 'https://demo.example';

function preflight(server: Server, path: string, origin: string): Promise<request.Response> {
  return request(server).options(path).set('origin', origin).set('access-control-request-method', 'GET');
}

describe('the cross-origin policy with no allowed origin', () => {
  const started = registerTaskApplication();

  it('answers no route with an access-control header', async () => {
    for (const route of PUBLISHED_ROUTES) {
      const response = await callRoute(started().server, route, { headers: { origin: ORIGIN } });

      expect({
        route: `${route.method} ${route.path}`,
        header: response.headers['access-control-allow-origin'],
      }).toEqual({
        route: `${route.method} ${route.path}`,
        header: undefined,
      });
    }
  });

  it('answers no preflight with an access-control header', async () => {
    const response = await preflight(started().server, '/api/v1/tasks', ORIGIN);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
