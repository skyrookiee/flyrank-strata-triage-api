import request from 'supertest';
import type { Response } from 'supertest';
import type { Server } from 'node:http';
import type { PublishedRoute } from './route-inventory';
import { pathWithIdentifier } from './task-routes';

export const SWEEP_IDENTIFIER = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';

export interface RouteCall {
  readonly authorization?: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

function pendingFor(server: Server, method: string, path: string): request.Test {
  switch (method) {
    case 'GET':
      return request(server).get(path);
    case 'POST':
      return request(server).post(path);
    case 'PUT':
      return request(server).put(path);
    case 'PATCH':
      return request(server).patch(path);
    case 'DELETE':
      return request(server).delete(path);
    default:
      throw new Error(`the method "${method}" is not one the sweep calls`);
  }
}

export function callRoute(server: Server, route: PublishedRoute, options: RouteCall = {}): Promise<Response> {
  const path = pathWithIdentifier(route, SWEEP_IDENTIFIER);
  const pending = pendingFor(server, route.method, path);

  if (options.authorization !== undefined) {
    pending.set('authorization', options.authorization);
  }
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    pending.set(name, value);
  }
  if (options.body !== undefined) {
    pending.send(options.body as object);
  }

  return pending;
}
