import request from 'supertest';
import type { SchemaObject } from '@nestjs/swagger';
import { PUBLISHED_ROUTES } from '../support/route-inventory';
import { REQUEST_BODIES } from '../support/request-bodies';
import { registerTaskApplication } from '../support/task-application';
import { DOCUMENT_URL } from '../../src/capabilities/service-runtime/openapi/openapi-setup';

interface Operation {
  readonly requestBody?: {
    readonly content?: Record<string, { readonly schema?: SchemaObject }>;
  };
}

interface OpenApiDocument {
  readonly paths: Record<string, Record<string, Operation>>;
}

const started = registerTaskApplication();

async function theDocument(): Promise<OpenApiDocument> {
  const response = await request(started().server).get(`/${DOCUMENT_URL}`);

  expect(response.status).toBe(200);

  return response.body as OpenApiDocument;
}

function publishedSchema(document: OpenApiDocument, method: string, path: string): SchemaObject | undefined {
  const operation = document.paths[path]?.[method.toLowerCase()];

  return operation?.requestBody?.content?.['application/json']?.schema;
}

describe('the published document names the body of every route', () => {
  it('publishes the body of the request the route carries', async () => {
    const document = await theDocument();
    const differences: string[] = [];

    for (const body of REQUEST_BODIES) {
      const route = `${body.method} ${body.path}`;
      const published = publishedSchema(document, body.method, body.path);

      if (published === undefined) {
        differences.push(`the published document describes no body for ${route}`);
        continue;
      }

      const members = Object.keys(published.properties ?? {}).sort();

      for (const member of body.accepted) {
        if (!members.includes(member)) {
          differences.push(`the request of ${route} accepts ${member}, and the published document does not name it`);
        }
      }

      for (const member of members) {
        if (!body.accepted.includes(member)) {
          differences.push(`the published document names ${member} for ${route}, and the request does not accept it`);
        }
      }

      expect({ route, schema: published }).toEqual({ route, schema: body.schema });
    }

    expect(differences).toEqual([]);
  });

  it('publishes no body on a route that carries none', async () => {
    const document = await theDocument();
    const stray: string[] = [];

    for (const route of PUBLISHED_ROUTES) {
      const carries = REQUEST_BODIES.some((body) => body.method === route.method && body.path === route.path);

      if (carries) {
        continue;
      }

      const operation = document.paths[route.path]?.[route.method.toLowerCase()];

      if (operation?.requestBody !== undefined) {
        stray.push(`${route.method} ${route.path}`);
      }
    }

    expect(stray).toEqual([]);
  });
});
