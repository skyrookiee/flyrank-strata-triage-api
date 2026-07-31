import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PUBLISHED_ROUTES,
  PROTECTED_ROUTES,
  PUBLIC_ROUTES,
  everyRouteOf,
  routeTableOf,
  sorted,
} from '../support/route-inventory';
import { callRoute } from '../support/route-call';
import { registerTaskApplication } from '../support/task-application';

const workspaceRoot = join(__dirname, '..', '..');

interface ErrorBody {
  readonly code: string;
}

   
                                                                          
             
  
                                                                           
                                                                          
                                 
   
function tracked(path: string): { performed: boolean; isTracked: boolean } {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', path], { cwd: workspaceRoot, stdio: 'ignore' });
    return { performed: true, isTracked: true };
  } catch (error) {
    const status = (error as { status?: number }).status;

    if (status === 1) {
      return { performed: true, isTracked: false };
    }

    const patterns = readFileSync(join(workspaceRoot, '.gitignore'), 'utf8').split(/\r?\n/);
    const ignored = patterns.some((pattern) => {
      const rule = pattern.trim();

      if (rule === '' || rule.startsWith('#') || rule.startsWith('!')) {
        return false;
      }

      return rule === path || (rule.endsWith('*') && path.startsWith(rule.slice(0, -1)));
    });

    return { performed: true, isTracked: !ignored };
  }
}

describe('the published routes', () => {
  const started = registerTaskApplication();

  it('publishes exactly the routes the contract describes', () => {
    expect(sorted(routeTableOf(started().app))).toEqual(sorted(PUBLISHED_ROUTES));
  });

  it('keeps the documentation surface out of the contract and still serves it', () => {
    const every = sorted(everyRouteOf(started().app));
    const documentation = every.filter((route) => route.includes(' /docs'));
    const inTheContract = sorted(routeTableOf(started().app)).filter((route) => route.includes(' /docs'));

    expect(documentation.length).toBeGreaterThan(0);
    expect(inTheContract).toEqual([]);
  });

  it('refuses every protected route when the credential is missing', async () => {
    for (const route of PROTECTED_ROUTES) {
      const response = await callRoute(started().server, route);
      const body = response.body as ErrorBody;

      expect({ route: `${route.method} ${route.path}`, status: response.status }).toEqual({
        route: `${route.method} ${route.path}`,
        status: 401,
      });
      expect({ route: `${route.method} ${route.path}`, code: body.code }).toEqual({
        route: `${route.method} ${route.path}`,
        code: 'unauthorized',
      });
    }
  });

  it('answers every public route without a credential', async () => {
    for (const route of PUBLIC_ROUTES) {
      const response = await callRoute(started().server, route);

      expect({ route: `${route.method} ${route.path}`, status: response.status }).not.toEqual({
        route: `${route.method} ${route.path}`,
        status: 401,
      });
    }
  });

  it('answers the public routes with the status the contract names', async () => {
    const publicRoute = (path: string) =>
      PUBLIC_ROUTES.find((route) => route.path === path) as (typeof PUBLIC_ROUTES)[number];
    const root = await callRoute(started().server, publicRoute('/api/v1'));
    const liveness = await callRoute(started().server, publicRoute('/api/v1/health'));
    const readiness = await callRoute(started().server, publicRoute('/api/v1/health/ready'));
    const registration = await callRoute(started().server, publicRoute('/api/v1/auth/register'));
    const login = await callRoute(started().server, publicRoute('/api/v1/auth/login'));

    expect(root.status).toBe(200);
    expect(liveness.status).toBe(200);
    expect([200, 503]).toContain(readiness.status);
    expect(registration.status).toBe(400);
    expect((registration.body as ErrorBody).code).toBe('validation_failed');
    expect(login.status).toBe(400);
    expect((login.body as ErrorBody).code).toBe('validation_failed');
  });

  it('carries the hardening headers on every response', async () => {
    for (const route of PUBLISHED_ROUTES) {
      const response = await callRoute(started().server, route);

      expect({ route: `${route.method} ${route.path}`, header: response.headers['x-content-type-options'] }).toEqual({
        route: `${route.method} ${route.path}`,
        header: 'nosniff',
      });
      expect({ route: `${route.method} ${route.path}`, header: response.headers['x-frame-options'] }).toEqual({
        route: `${route.method} ${route.path}`,
        header: 'DENY',
      });
    }
  });

  it('keeps the environment file out of version control and the contract in it', () => {
    const environment = tracked('.env');
    const contract = tracked('.env.example');

    expect(environment.performed).toBe(true);
    expect(contract.performed).toBe(true);
    expect(environment.isTracked).toBe(false);
    expect(contract.isTracked).toBe(true);
  });
});
