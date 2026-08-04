import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { RootDescriptionController } from '../../src/capabilities/service-runtime/root-description.controller';

describe('root description', () => {
  it('describes the service exactly as the published contract states', () => {
    const controller = new RootDescriptionController(new RouteCatalog());
    controller.onModuleInit();

    expect(controller.describe()).toEqual({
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

  it('lists the same routes however many of them the service has implemented', () => {
    const catalog = new RouteCatalog();
    const controller = new RootDescriptionController(catalog);
    controller.onModuleInit();
    catalog.register('GET', '/tasks');

    expect(Object.keys(controller.describe().routeGroups)).toEqual([
      'public',
      'authentication',
      'tasks',
      'triage',
      'workflows',
      'reports',
      'jobs',
    ]);
  });

  it('gives a caller its own copy of the route groups', () => {
    const controller = new RootDescriptionController(new RouteCatalog());
    controller.onModuleInit();

    const described = controller.describe();
    described.routeGroups['public']?.push('GET /api/v1/injected');

    expect(controller.describe().routeGroups['public']).toEqual([
      'GET /api/v1',
      'GET /api/v1/health',
      'GET /api/v1/health/ready',
      'GET /api/v1/ops',
    ]);
  });
});
