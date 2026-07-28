import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';
import { parseReportPeriod, REPORT_PERIOD_MEMBERS } from './report-period';
import type { ReportPeriodRequest } from './report-period';
import { REPORT_KINDS, isReportKind } from './report-kind';
import type { ReportKind } from './report-kind';

export interface ReportRequest {
  readonly force: boolean;
  readonly kind: ReportKind;
  readonly period: ReportPeriodRequest;
                                                                                  
  readonly later: boolean;
}

export const REPORT_MEMBERS = ['force', 'kind', 'later', ...REPORT_PERIOD_MEMBERS] as const;

export function validateReportRequest(body: unknown): ReportRequest {
  if (body === undefined || body === null) {
    return { force: false, kind: 'usage', period: { from: null, to: null, days: null }, later: false };
  }

  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, REPORT_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a report request' });
    }
  }

  const force = body['force'];

  if (force !== undefined && typeof force !== 'boolean') {
    problems.push({ field: 'force', message: 'must be true or false' });
  }

  const later = body['later'];

  if (later !== undefined && typeof later !== 'boolean') {
    problems.push({ field: 'later', message: 'must be true or false' });
  }

  const kindValue = body['kind'];
  let kind: ReportKind = 'usage';

  if (kindValue !== undefined) {
    if (typeof kindValue !== 'string' || !isReportKind(kindValue)) {
      problems.push({ field: 'kind', message: `must be one of ${REPORT_KINDS.join(', ')}` });
    } else {
      kind = kindValue;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { force: force === true, kind, period: parseReportPeriod(body), later: later === true };
}
