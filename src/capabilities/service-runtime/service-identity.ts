import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SERVICE_NAME = 'Strata API';

export const DOCUMENTATION_LOCATION = 'docs/openapi.json';

export const API_PREFIX = 'api/v1';

export const ROUTE_GROUPS: Record<string, readonly string[]> = {
  public: [`GET /${API_PREFIX}`, `GET /${API_PREFIX}/health`, `GET /${API_PREFIX}/health/ready`],
  authentication: [`POST /${API_PREFIX}/auth/register`, `POST /${API_PREFIX}/auth/login`, `GET /${API_PREFIX}/auth/me`],
  tasks: [
    `GET /${API_PREFIX}/tasks`,
    `POST /${API_PREFIX}/tasks`,
    `GET /${API_PREFIX}/tasks/{id}`,
    `PATCH /${API_PREFIX}/tasks/{id}`,
    `DELETE /${API_PREFIX}/tasks/{id}`,
  ],
  triage: [
    `POST /${API_PREFIX}/tasks/{id}/classify`,
    `GET /${API_PREFIX}/tasks/{id}/classifications`,
    `GET /${API_PREFIX}/ai/usage`,
  ],
};

   
                                                                               
                                                                        
                                       
   
export const SERVICE_VERSION = readManifestVersion();

function readManifestVersion(): string {
  const manifestPath = join(__dirname, '..', '..', '..', 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: unknown };

  if (typeof manifest.version !== 'string') {
    throw new Error(`the package manifest at ${manifestPath} carries no version`);
  }

  return manifest.version;
}
