import type { RouteCatalog, RouteEntry } from '../../src/capabilities/service-runtime/route-catalog';

export const TASK_COLLECTION_PATH = '/api/v1/tasks';

export interface TaskRoute {
  readonly method: string;
  readonly path: string;
}

export function taskRoutes(catalog: RouteCatalog): TaskRoute[] {
  return catalog.entries.filter(isTaskRoute).map((entry) => ({ method: entry.method, path: entry.path }));
}

function isTaskRoute(entry: RouteEntry): boolean {
  if (entry.path === TASK_COLLECTION_PATH) {
    return entry.method === 'GET';
  }

  return entry.path.startsWith(`${TASK_COLLECTION_PATH}/`);
}

export function addressesOneTask(route: TaskRoute): boolean {
  return route.path.startsWith(`${TASK_COLLECTION_PATH}/`);
}

export function addressesTheTaskDirectly(route: TaskRoute): boolean {
  const segments = route.path.split('/');
  const last = segments[segments.length - 1] ?? '';

  return last.startsWith('{') && last.endsWith('}');
}

export function pathWithIdentifier(route: TaskRoute, identifier: string): string {
  return route.path.replace(/\{[^}]+\}/g, identifier);
}

export function routeName(route: TaskRoute): string {
  return `${route.method} ${route.path}`;
}
