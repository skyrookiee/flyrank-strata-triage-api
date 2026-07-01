import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { RootDescriptionController } from '../../src/capabilities/service-runtime/root-description.controller';

describe('root description', () => {
  it('describes the service, its version, its documentation and its route groups', () => {
    const controller = new RootDescriptionController(new RouteCatalog());
    controller.onModuleInit();

    expect(controller.describe()).toEqual({
      name: 'Strata API',
      version: '1.0.0',
      documentation: 'docs/openapi.json',
      routeGroups: { public: ['GET /api/v1'] },
    });
  });

  it('lists the public group, because that is the only group that exists yet', () => {
    const controller = new RootDescriptionController(new RouteCatalog());
    controller.onModuleInit();

    expect(Object.keys(controller.describe().routeGroups)).toEqual(['public']);
  });

  it('reports the route groups as they are registered rather than a fixed list', () => {
    const catalog = new RouteCatalog();
    const controller = new RootDescriptionController(catalog);
    controller.onModuleInit();
    catalog.register('public', 'GET', '/health');

    expect(controller.describe().routeGroups['public']).toEqual(['GET /api/v1', 'GET /api/v1/health']);
  });
});
