import { isUuid } from '../../service-runtime/identifiers';

export function isJobIdentifier(value: string): boolean {
  return isUuid(value);
}
