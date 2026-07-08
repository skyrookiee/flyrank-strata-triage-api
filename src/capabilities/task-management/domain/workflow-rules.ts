import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import type { FieldCheck } from './task-rules';

export const MAXIMUM_WORKFLOW_NAME_LENGTH = 200;

export function checkWorkflowName(value: string | null | undefined): FieldCheck<string> {
  if (typeof value !== 'string') {
    return { value: '', problem: { field: 'name', message: 'must not be blank' } };
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return { value: '', problem: { field: 'name', message: 'must not be blank' } };
  }

  if (trimmed.length > MAXIMUM_WORKFLOW_NAME_LENGTH) {
    return {
      value: '',
      problem: { field: 'name', message: `must be at most ${MAXIMUM_WORKFLOW_NAME_LENGTH} characters` },
    };
  }

  return { value: trimmed, problem: null };
}

export function unknownWorkflowMemberProblem(field: string): ErrorDetail {
  return { field, message: 'is not a member of a workflow' };
}
