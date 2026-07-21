import { isUuid } from '../../service-runtime/identifiers';

export function isScheduleIdentifier(value: string): boolean {
  return isUuid(value);
}
