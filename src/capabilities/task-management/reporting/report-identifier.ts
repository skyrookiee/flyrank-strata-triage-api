import { isUuid } from '../../service-runtime/identifiers';

export function isReportIdentifier(value: string): boolean {
  return isUuid(value);
}
