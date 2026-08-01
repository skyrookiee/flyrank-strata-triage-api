import type { INestApplication } from '@nestjs/common';
import { DOCUMENTATION_PATH } from '../../src/capabilities/service-runtime/openapi/openapi-setup';

export interface PublishedRoute {
  readonly method: string;
  readonly path: string;
  readonly public: boolean;
}

export const PUBLISHED_ROUTES: readonly PublishedRoute[] = [
  { method: 'GET', path: '/api/v1', public: true },
  { method: 'GET', path: '/api/v1/health', public: true },
  { method: 'GET', path: '/api/v1/health/ready', public: true },
  { method: 'GET', path: '/api/v1/metrics', public: true },
  { method: 'GET', path: '/api/v1/ops', public: true },
  { method: 'POST', path: '/api/v1/auth/register', public: true },
  { method: 'POST', path: '/api/v1/auth/login', public: true },
  { method: 'POST', path: '/api/v1/auth/refresh', public: true },
  { method: 'POST', path: '/api/v1/auth/logout', public: true },
  { method: 'POST', path: '/api/v1/auth/logout-all', public: false },
  { method: 'GET', path: '/api/v1/auth/me', public: false },
  { method: 'GET', path: '/api/v1/public/info', public: true },
  { method: 'GET', path: '/api/v1/protected/profile', public: false },
  { method: 'GET', path: '/api/v1/tasks', public: false },
  { method: 'POST', path: '/api/v1/tasks', public: false },
  { method: 'GET', path: '/api/v1/tasks/{id}', public: false },
  { method: 'PATCH', path: '/api/v1/tasks/{id}', public: false },
  { method: 'PUT', path: '/api/v1/tasks/{id}', public: false },
  { method: 'DELETE', path: '/api/v1/tasks/{id}', public: false },
  { method: 'POST', path: '/api/v1/tasks/{id}/classify', public: false },
  { method: 'POST', path: '/api/v1/tasks/{id}/decisions', public: false },
  { method: 'GET', path: '/api/v1/tasks/{id}/classifications', public: false },
  { method: 'GET', path: '/api/v1/ai/usage', public: false },
  { method: 'GET', path: '/api/v1/workflows', public: false },
  { method: 'POST', path: '/api/v1/workflows', public: false },
  { method: 'GET', path: '/api/v1/workflows/{id}', public: false },
  { method: 'PUT', path: '/api/v1/workflows/{id}', public: false },
  { method: 'POST', path: '/api/v1/workflows/{id}/runs', public: false },
  { method: 'GET', path: '/api/v1/workflows/{id}/runs/{runId}', public: false },
  { method: 'POST', path: '/api/v1/reports', public: false },
  { method: 'GET', path: '/api/v1/reports', public: false },
  { method: 'GET', path: '/api/v1/reports/{id}', public: false },
  { method: 'GET', path: '/api/v1/reports/{id}/file', public: false },
  { method: 'GET', path: '/api/v1/reports/{id}/export', public: false },
  { method: 'POST', path: '/api/v1/reports/{id}/email', public: false },
  { method: 'DELETE', path: '/api/v1/reports/{id}', public: false },
  { method: 'POST', path: '/api/v1/jobs', public: false },
  { method: 'GET', path: '/api/v1/jobs', public: false },
  { method: 'GET', path: '/api/v1/jobs/{id}', public: false },
  { method: 'POST', path: '/api/v1/job-schedules', public: false },
  { method: 'GET', path: '/api/v1/job-schedules', public: false },
  { method: 'DELETE', path: '/api/v1/job-schedules/{id}', public: false },
  { method: 'GET', path: '/api/v1/job-schedules/{id}/fires', public: false },
];

export const PUBLIC_ROUTES: readonly PublishedRoute[] = PUBLISHED_ROUTES.filter((route) => route.public);

export const PROTECTED_ROUTES: readonly PublishedRoute[] = PUBLISHED_ROUTES.filter((route) => !route.public);

export interface EnumeratedRoute {
  readonly method: string;
  readonly path: string;
}

interface ExpressLayer {
  readonly route?: {
    readonly path?: unknown;
    readonly methods?: Record<string, boolean>;
  };
}

function publishedPath(path: unknown): string {
  if (typeof path !== 'string') {
    return '';
  }

  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function isDocumentationRoute(path: string): boolean {
  return path === `/${DOCUMENTATION_PATH}` || path.startsWith(`/${DOCUMENTATION_PATH}/`);
}

export function everyRouteOf(app: INestApplication): EnumeratedRoute[] {
  const instance = app.getHttpAdapter().getInstance() as unknown as {
    readonly router?: { readonly stack: readonly ExpressLayer[] };
  };
  const routes: EnumeratedRoute[] = [];

  for (const layer of instance.router?.stack ?? []) {
    const methods = layer.route?.methods;

    if (methods === undefined) {
      continue;
    }

    const enabled = Object.entries(methods)
      .filter(([, isEnabled]) => isEnabled)
      .map(([method]) => method.toUpperCase());

    if (enabled.length !== 1) {
      continue;
    }

    routes.push({ method: enabled[0] as string, path: publishedPath(layer.route?.path) });
  }

  return routes;
}

export function routeTableOf(app: INestApplication): EnumeratedRoute[] {
  return everyRouteOf(app).filter((route) => !isDocumentationRoute(route.path));
}

export function sorted(routes: readonly { method: string; path: string }[]): string[] {
  return routes.map((route) => `${route.method} ${route.path}`).sort();
}
