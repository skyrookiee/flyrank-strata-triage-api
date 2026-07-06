import request from 'supertest';
import type { Server } from 'node:http';
import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { callRoute } from '../support/route-call';
import { registerTaskApplication } from '../support/task-application';

process.env['CORS_ALLOWED_ORIGINS'] = 'https://demo.example';

const ALLOWED = 'https://demo.example';
const REFUSED = 'https://other.example';

function preflight(server: Server, path: string, origin: string): Promise<request.Response> {
  return request(server).options(path).set('origin', origin).set('access-control-request-method', 'GET');
}

describe('the cross-origin policy with an allowed origin', () => {
  const started = registerTaskApplication();

  it('answers the allowed origin with an access-control header', async () => {
    for (const route of PUBLISHED_ROUTES) {
      const response = await callRoute(started().server, route, { headers: { origin: ALLOWED } });

      expect({
        route: `${route.method} ${route.path}`,
        header: response.headers['access-control-allow-origin'],
      }).toEqual({
        route: `${route.method} ${route.path}`,
        header: ALLOWED,
      });
    }
  });

  it('answers an origin that is not allowed with no access-control header', async () => {
    for (const route of PUBLISHED_ROUTES) {
      const response = await callRoute(started().server, route, { headers: { origin: REFUSED } });

      expect({
        route: `${route.method} ${route.path}`,
        header: response.headers['access-control-allow-origin'],
      }).toEqual({
        route: `${route.method} ${route.path}`,
        header: undefined,
      });
    }
  });

  it('answers the preflight of the allowed origin and refuses the preflight of the other', async () => {
    const allowed = await preflight(started().server, '/api/v1/tasks', ALLOWED);
    const refused = await preflight(started().server, '/api/v1/tasks', REFUSED);

    expect(allowed.headers['access-control-allow-origin']).toBe(ALLOWED);
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
  });
});
