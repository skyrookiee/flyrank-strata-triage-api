import { Injectable } from '@nestjs/common';
import { API_PREFIX } from './service-identity';

interface RouteEntry {
  readonly group: string;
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
  private readonly groups = new Map<string, string[]>();
  private readonly entries: RouteEntry[] = [];

  register(group: string, method: string, relativePath: string): void {
    const path = `/${API_PREFIX}${relativePath}`;
    const routes = this.groups.get(group) ?? [];
    const entry = `${method.toUpperCase()} ${path}`;
    if (!routes.includes(entry)) {
      routes.push(entry);
    }
    this.groups.set(group, routes);
    this.entries.push({ group, method: method.toUpperCase(), path });
  }

  describe(): Record<string, string[]> {
    const described: Record<string, string[]> = {};
    for (const [group, routes] of this.groups) {
      described[group] = [...routes];
    }
    return described;
  }

  methodMismatch(requestPath: string, requestMethod: string): boolean {
    const method = requestMethod.toUpperCase();
    return this.entries.some((entry) => entry.method !== method && matchesPattern(entry.path, requestPath));
  }
}
