import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';

describe('route catalog', () => {
  it('reports that the path exists under a different method', () => {
    const catalog = new RouteCatalog();
    catalog.register('GET', '');

    expect(catalog.methodMismatch('/api/v1', 'POST')).toBe(true);
  });

  it('reports that the path does not exist at all', () => {
    const catalog = new RouteCatalog();
    catalog.register('GET', '');

    expect(catalog.methodMismatch('/api/v1/does-not-exist', 'GET')).toBe(false);
  });

  it('reports no mismatch when the method the request used is the one the route has', () => {
    const catalog = new RouteCatalog();
    catalog.register('GET', '');

    expect(catalog.methodMismatch('/api/v1', 'GET')).toBe(false);
  });

  it('matches a route that carries a path parameter', () => {
    const catalog = new RouteCatalog();
    catalog.register('GET', '/tasks/:id');

    expect(catalog.methodMismatch('/api/v1/tasks/1f0c9d2e', 'DELETE')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/tasks/1f0c9d2e', 'GET')).toBe(false);
  });

  it('reads the method whatever case it was written in', () => {
    const catalog = new RouteCatalog();
    catalog.register('get', '');

    expect(catalog.methodMismatch('/api/v1', 'POST')).toBe(true);
  });

  it('keeps the routes of every module apart', () => {
    const catalog = new RouteCatalog();
    catalog.register('GET', '');
    catalog.register('GET', '/health');
    catalog.register('POST', '/auth/login');

    expect(catalog.methodMismatch('/api/v1/health', 'POST')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/auth/login', 'GET')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/auth/login', 'POST')).toBe(false);
  });
});
