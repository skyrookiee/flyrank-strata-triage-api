import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { ReportKind } from '../reporting/report';

export interface JobRequest {
  readonly kind: ReportKind;
  readonly force: boolean;
}

const REQUEST_MEMBERS = ['kind', 'force'] as const;

const KINDS: readonly ReportKind[] = ['usage'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateJobRequest(body: unknown): JobRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!(REQUEST_MEMBERS as readonly string[]).includes(member)) {
      problems.push({ field: member, message: 'is not a field of a job request' });
    }
  }

  const kind = body['kind'];

  if (kind === undefined) {
    problems.push({ field: 'kind', message: 'must name the report the job is for' });
  } else if (typeof kind !== 'string' || !KINDS.includes(kind as ReportKind)) {
    problems.push({ field: 'kind', message: `must be one of ${KINDS.join(', ')}` });
  }

  const force = body['force'];

  if (force !== undefined && typeof force !== 'boolean') {
    problems.push({ field: 'force', message: 'must be true or false' });
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { kind: kind as ReportKind, force: force === true };
}
