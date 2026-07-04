import { Injectable } from '@nestjs/common';
import { API_PREFIX } from './service-identity';

export interface RouteEntry {
  readonly method: string;
  readonly path: string;
}

function escapeSegment(segment: string): string {
  return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesPattern(pattern: string, path: string): boolean {
  const source = pattern
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        return '[^/]+';
      }
      if (segment.startsWith('{') && segment.endsWith('}')) {
        return '.*';
      }
      return escapeSegment(segment);
    })
    .join('/');

  return new RegExp(`^${source}$`).test(path);
}

@Injectable()
export class RouteCatalog {
  private readonly registered: RouteEntry[] = [];

  get entries(): readonly RouteEntry[] {
    return this.registered;
  }

  register(method: string, relativePath: string): void {
    this.registered.push({ method: method.toUpperCase(), path: `/${API_PREFIX}${relativePath}` });
  }

  methodMismatch(requestPath: string, requestMethod: string): boolean {
    const method = requestMethod.toUpperCase();
    return this.registered.some((entry) => entry.method !== method && matchesPattern(entry.path, requestPath));
  }
}
