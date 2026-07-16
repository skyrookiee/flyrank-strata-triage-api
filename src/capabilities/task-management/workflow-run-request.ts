import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { isPlainObject } from '../service-runtime/plain-object';
import { isOneOf } from '../service-runtime/names';

export interface WorkflowRunRequest {
  readonly taskId: string;
}

export const RUN_REQUEST_MEMBERS = ['taskId'] as const;

export function validateWorkflowRunRequest(body: unknown): WorkflowRunRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, RUN_REQUEST_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a run request' });
    }
  }

  const taskId = body['taskId'];
  let taskValue = '';

  if (taskId === undefined) {
    problems.push({ field: 'taskId', message: 'is required' });
  } else if (typeof taskId !== 'string') {
    problems.push({ field: 'taskId', message: 'must be a string' });
  } else {
    const trimmed = taskId.trim();

    if (trimmed.length === 0) {
      problems.push({ field: 'taskId', message: 'must not be empty' });
    } else {
      taskValue = trimmed;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { taskId: taskValue };
}
