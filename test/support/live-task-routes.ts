import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { createApplication } from './application';
import { taskRoutes } from './task-routes';
import type { TaskRoute } from './task-routes';

export async function liveTaskRoutes(): Promise<TaskRoute[]> {
  const app = await createApplication();

  try {
    return taskRoutes(app.get(RouteCatalog));
  } finally {
    await app.close();
  }
}
