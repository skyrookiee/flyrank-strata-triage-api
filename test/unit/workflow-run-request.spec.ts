import { validateWorkflowRunRequest } from '../../src/capabilities/task-management/workflow-run-request';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

function fieldsOf(value: unknown): string[] {
  try {
    validateWorkflowRunRequest(value);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return (error.details ?? []).map((detail) => detail.field).sort();
    }
    throw error;
  }
  throw new Error('the request was accepted but a refusal was expected');
}

describe('the request that starts a run', () => {
  it('accepts a request that names a task', () => {
    const taskId = '3f0c9d2e-4c4a-4a5f-9f2a-2b6a3d5e7c81';

    expect(validateWorkflowRunRequest({ taskId })).toEqual({ taskId });
  });

  it('refuses a body that is not an object', () => {
    expect(fieldsOf('a run')).toEqual(['body']);
    expect(fieldsOf(null)).toEqual(['body']);
    expect(fieldsOf([])).toEqual(['body']);
  });

  it('refuses a request that names no task', () => {
    expect(fieldsOf({})).toEqual(['taskId']);
  });

  it('refuses a task that is not a string', () => {
    expect(fieldsOf({ taskId: 42 })).toEqual(['taskId']);
  });

  it('refuses a task that is blank', () => {
    expect(fieldsOf({ taskId: '   ' })).toEqual(['taskId']);
  });

  it('refuses a member the request does not have', () => {
    expect(fieldsOf({ taskId: '3f0c9d2e-4c4a-4a5f-9f2a-2b6a3d5e7c81', steps: 3 })).toEqual(['steps']);
  });

  it('names every offending member in one refusal', () => {
    expect(fieldsOf({ taskId: 42, steps: 3 })).toEqual(['steps', 'taskId']);
  });
});
