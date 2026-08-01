import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const SERVICE_NAME = 'Strata API';

export const DOCUMENTATION_LOCATION = 'docs/openapi.json';

export const API_PREFIX = 'api/v1';

export const ROUTE_GROUPS: Record<string, readonly string[]> = {
  public: [
    `GET /${API_PREFIX}`,
    `GET /${API_PREFIX}/health`,
    `GET /${API_PREFIX}/health/ready`,
    `GET /${API_PREFIX}/ops`,
  ],
  authentication: [
    `POST /${API_PREFIX}/auth/register`,
    `POST /${API_PREFIX}/auth/login`,
    `GET /${API_PREFIX}/auth/me`,
    `POST /${API_PREFIX}/auth/refresh`,
    `POST /${API_PREFIX}/auth/logout`,
    `POST /${API_PREFIX}/auth/logout-all`,
    `GET /${API_PREFIX}/public/info`,
    `GET /${API_PREFIX}/protected/profile`,
  ],
  tasks: [
    `GET /${API_PREFIX}/tasks`,
    `POST /${API_PREFIX}/tasks`,
    `GET /${API_PREFIX}/tasks/{id}`,
    `PATCH /${API_PREFIX}/tasks/{id}`,
    `PUT /${API_PREFIX}/tasks/{id}`,
    `DELETE /${API_PREFIX}/tasks/{id}`,
  ],
  triage: [
    `POST /${API_PREFIX}/tasks/{id}/classify`,
    `POST /${API_PREFIX}/tasks/{id}/decisions`,
    `GET /${API_PREFIX}/tasks/{id}/classifications`,
    `GET /${API_PREFIX}/ai/usage`,
  ],
  workflows: [
    `GET /${API_PREFIX}/workflows`,
    `POST /${API_PREFIX}/workflows`,
    `GET /${API_PREFIX}/workflows/{id}`,
    `PUT /${API_PREFIX}/workflows/{id}`,
    `POST /${API_PREFIX}/workflows/{id}/runs`,
    `GET /${API_PREFIX}/workflows/{id}/runs/{runId}`,
  ],
  reports: [`POST /${API_PREFIX}/reports`, `GET /${API_PREFIX}/reports/{id}/file`],
  jobs: [`POST /${API_PREFIX}/jobs`, `GET /${API_PREFIX}/jobs/{id}`],
};

   
                                                                               
                                                                        
                                       
   
export const SERVICE_VERSION = readManifestVersion();

function manifestPath(): string {
  let current = __dirname;

  for (;;) {
    const candidate = join(current, 'package.json');

    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = dirname(current);

    if (parent === current) {
      throw new Error(`no package manifest was found above "${__dirname}"`);
    }

    current = parent;
  }
}

function readManifestVersion(): string {
  const location = manifestPath();
  const manifest = JSON.parse(readFileSync(location, 'utf8')) as { version?: unknown };

  if (typeof manifest.version !== 'string') {
    throw new Error(`the package manifest at ${location} carries no version`);
  }

  return manifest.version;
}
