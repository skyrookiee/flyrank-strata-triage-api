import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';

describe('route catalog', () => {
  it('describes no groups before any route is registered', () => {
    expect(new RouteCatalog().describe()).toEqual({});
  });

  it('collects the routes registered under a group', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'get', '');
    catalog.register('public', 'GET', '/health');

    expect(catalog.describe()).toEqual({ public: ['GET /api/v1', 'GET /api/v1/health'] });
  });

  it('keeps the same route from appearing twice in a group', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');
    catalog.register('public', 'GET', '');

    expect(catalog.describe()['public']).toEqual(['GET /api/v1']);
  });

  it('keeps separate groups apart', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');
    catalog.register('tasks', 'GET', '/tasks');

    expect(Object.keys(catalog.describe())).toEqual(['public', 'tasks']);
  });

  it('does not let a reader change the catalog through the description it returned', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');

    const described = catalog.describe();
    described['public']?.push('GET /api/v1/injected');

    expect(catalog.describe()['public']).toEqual(['GET /api/v1']);
  });

  it('reports that the path exists under a different method', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');

    expect(catalog.methodMismatch('/api/v1', 'POST')).toBe(true);
  });

  it('reports that the path does not exist at all', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');

    expect(catalog.methodMismatch('/api/v1/does-not-exist', 'GET')).toBe(false);
  });

  it('reports no mismatch when the method the request used is the one the route has', () => {
    const catalog = new RouteCatalog();
    catalog.register('public', 'GET', '');

    expect(catalog.methodMismatch('/api/v1', 'GET')).toBe(false);
  });

  it('matches a route that carries a path parameter', () => {
    const catalog = new RouteCatalog();
    catalog.register('tasks', 'GET', '/tasks/:id');

    expect(catalog.methodMismatch('/api/v1/tasks/1f0c9d2e', 'DELETE')).toBe(true);
    expect(catalog.methodMismatch('/api/v1/tasks/1f0c9d2e', 'GET')).toBe(false);
  });
});
