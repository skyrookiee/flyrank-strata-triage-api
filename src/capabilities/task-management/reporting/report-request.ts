import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';

export interface ReportRequest {
  readonly force: boolean;
}

const REQUEST_MEMBERS = ['force'] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateReportRequest(body: unknown): ReportRequest {
  if (body === undefined || body === null) {
    return { force: false };
  }

  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!(REQUEST_MEMBERS as readonly string[]).includes(member)) {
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
