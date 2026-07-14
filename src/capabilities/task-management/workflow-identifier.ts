import { isUuid } from '../service-runtime/identifiers';

export function isWorkflowIdentifier(value: string): boolean {
  return isUuid(value);
}
