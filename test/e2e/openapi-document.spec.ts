import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { registerTaskApplication } from '../support/task-application';
import { DOCUMENT_URL } from '../../src/capabilities/service-runtime/openapi/openapi-setup';

const workspaceRoot = join(__dirname, '..', '..');

function filesUnder(directory: string, prefix = ''): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;

    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') {
        continue;
      }

      found.push(...filesUnder(join(directory, entry.name), path));
      continue;
    }

    found.push(path);
  }

  return found;
}

   
                                                  
  
                                                                             
                                                                    
   
function handWrittenContracts(): string[] {
  let paths: string[];

  try {
    paths = execFileSync('git', ['ls-files'], { cwd: workspaceRoot, encoding: 'utf8' }).split('\n');
  } catch {
    paths = filesUnder(workspaceRoot);
  }

  return paths.filter((path) => /(openapi|swagger)/i.test(path)).filter((path) => /\.(json|ya?ml)$/.test(path));
}

interface Operation {
  readonly summary?: string;
  readonly tags?: readonly string[];
  readonly security?: readonly { readonly [scheme: string]: readonly string[] }[];
  readonly requestBody?: {
    readonly required?: boolean;
    readonly content?: Record<string, { readonly schema?: { readonly properties?: Record<string, unknown> } }>;
  };
  readonly parameters?: readonly { readonly name?: string; readonly description?: string }[];
  readonly responses?: Record<string, unknown>;
}

interface OpenApiDocument {
  readonly openapi: string;
  readonly info: { readonly title: string; readonly version: string };
  readonly components?: { readonly securitySchemes?: Record<string, { readonly scheme?: string }> };
  readonly paths: Record<string, Record<string, Operation>>;
}

const started = registerTaskApplication();

async function theDocument(): Promise<OpenApiDocument> {
  const response = await request(started().server).get(`/${DOCUMENT_URL}`);

  expect(response.status).toBe(200);

  return response.body as OpenApiDocument;
}

function documentedRoutes(document: OpenApiDocument): string[] {
  const routes: string[] = [];

  for (const [path, operations] of Object.entries(document.paths)) {
    for (const method of Object.keys(operations)) {
      routes.push(`${method.toUpperCase()} ${path}`);
    }
  }

  return routes.sort();
}

describe('the OpenAPI document', () => {
  it('is served as a document', async () => {
    const document = await theDocument();

    expect(document.openapi).toMatch(/^3\./);
    expect(document.info.title).toBe('Strata API');
    expect(document.info.version).not.toBe('');
  });

  it('is generated rather than written by hand', () => {
    expect(handWrittenContracts()).toEqual([]);
  });

  it('lists exactly the routes the contract publishes', async () => {
    const document = await theDocument();

    const published = PUBLISHED_ROUTES.map((route) => `${route.method} ${route.path}`).sort();

    expect(documentedRoutes(document)).toEqual(published);
  });

  it('names a bearer credential for the protected routes and none for the public ones', async () => {
    const document = await theDocument();

    for (const route of PUBLISHED_ROUTES) {
      const operation = document.paths[route.path]?.[route.method.toLowerCase()];
      const secured = operation?.security !== undefined && operation.security.length > 0;

      expect({ route: `${route.method} ${route.path}`, secured }).toEqual({
        route: `${route.method} ${route.path}`,
        secured: !route.public,
      });
    }
  });

  it('declares the bearer scheme the credentials are presented under', async () => {
    const document = await theDocument();

    expect(document.components?.securitySchemes?.['bearer']).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'The token the login endpoint issues.',
    });
  });

  it('describes the body a task is created with, so the cycle can be driven from the browser', async () => {
    const document = await theDocument();
    const operation = document.paths['/api/v1/tasks']?.['post'];
    const schema = operation?.requestBody?.content?.['application/json']?.schema;
    const properties = Object.keys(schema?.properties ?? {});

    expect(properties.sort()).toEqual(['category', 'description', 'done', 'dueAt', 'priority', 'status', 'title']);
    expect(operation?.requestBody?.required).toBe(true);
  });

  it('names the parameters the listing of the tasks takes, so the filters can be driven from the browser', async () => {
    const document = await theDocument();
    const operation = document.paths['/api/v1/tasks']?.['get'];
    const parameters = (operation?.parameters ?? []).map((parameter) => parameter.name);

    expect(parameters.sort()).toEqual([
      'archived',
      'category',
      'due',
      'page',
      'pageSize',
      'priority',
      'search',
      'sort',
      'status',
    ]);
  });

  it('names the refusals a route can answer with', async () => {
    const document = await theDocument();
    const operation = document.paths['/api/v1/tasks']?.['post'];

    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(['201', '400', '401', '429', '500']);
  });
});

describe('the browser interface', () => {
  it('is served at /docs', async () => {
    const response = await request(started().server).get('/docs');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('swagger');
  });
});
