import { isUuid } from '../service-runtime/identifiers';

export function isWorkflowRunIdentifier(value: string): boolean {
  return isUuid(value);
}
