import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';

export interface ReportRequest {
  readonly force: boolean;
}

export const REPORT_MEMBERS = ['force'] as const;

export function validateReportRequest(body: unknown): ReportRequest {
  if (body === undefined || body === null) {
    return { force: false };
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

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { force: force === true };
}
