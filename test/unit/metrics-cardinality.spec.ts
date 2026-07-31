import {
  routeTemplate,
  UNMATCHED_ROUTE,
} from '../../src/capabilities/service-runtime/logging/request-logging.middleware';
import type { IdentifiedRequest } from '../../src/capabilities/service-runtime/logging/request-identifier.middleware';

function aRequest(overrides: Record<string, unknown>): IdentifiedRequest {
  return { method: 'GET', path: '/', headers: {}, ...overrides } as unknown as IdentifiedRequest;
}

describe('the route label of a measurement', () => {
  it('names a matched route by its template, not by the identifier of the call', () => {
    const request = aRequest({
      baseUrl: '/api/v1',
      route: { path: '/tasks/:id' },
    });

    expect(routeTemplate(request)).toBe('/api/v1/tasks/{id}');
  });

  it('gives every unmatched path the same bounded label', () => {
    for (const path of ['/nonsense', '/nonsense/one', '/a/very/long/path/that/a/scanner/invented']) {
      expect(routeTemplate(aRequest({ path }))).toBe(UNMATCHED_ROUTE);
    }
  });
});
