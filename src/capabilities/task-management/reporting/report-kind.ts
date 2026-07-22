import { isOneOf } from '../../service-runtime/names';

export type ReportKind = 'usage' | 'operations' | 'combined';

export const REPORT_KINDS: readonly ReportKind[] = ['usage', 'operations', 'combined'];

export function isReportKind(value: string): value is ReportKind {
  return isOneOf(value, REPORT_KINDS);
}
