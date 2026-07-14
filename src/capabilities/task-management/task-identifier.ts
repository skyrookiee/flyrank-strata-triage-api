import { isUuid } from '../service-runtime/identifiers';

export function isTaskIdentifier(value: string): boolean {
  return isUuid(value);
}
