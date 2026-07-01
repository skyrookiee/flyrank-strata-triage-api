import { Injectable } from '@nestjs/common';

@Injectable()
export class RouteCatalog {
  private readonly groups = new Map<string, string[]>();

  register(group: string, method: string, path: string): void {
    const routes = this.groups.get(group) ?? [];
    const entry = `${method.toUpperCase()} ${path}`;
    if (!routes.includes(entry)) {
      routes.push(entry);
    }
    this.groups.set(group, routes);
  }

  describe(): Record<string, string[]> {
    const described: Record<string, string[]> = {};
    for (const [group, routes] of this.groups) {
      described[group] = [...routes];
    }
    return described;
  }
}
