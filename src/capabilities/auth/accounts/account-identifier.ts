import { isUuid } from '../../service-runtime/identifiers';

export function isAccountIdentifier(value: string): boolean {
  return isUuid(value);
}
