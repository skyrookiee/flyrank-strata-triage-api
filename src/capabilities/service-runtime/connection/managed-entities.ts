import type { ManagedEntity } from './data-source';

const registry: ManagedEntity[] = [];

export function registerManagedEntity(entity: ManagedEntity): void {
  registry.push(entity);
}

export function managedEntities(): readonly ManagedEntity[] {
  return registry;
}
