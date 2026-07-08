import { validateJobRequest } from '../../src/capabilities/task-management/jobs/job-request';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the job request', () => {
  function detailsOf(body: unknown): readonly { field: string; message: string }[] {
    try {
      validateJobRequest(body);
    } catch (error) {
      return (error as ValidationFailedError).details ?? [];
    }

    return [];
  }

  it('asks for the report the request names', () => {
    expect(validateJobRequest({ kind: 'usage' })).toEqual({ kind: 'usage', force: false });
  });

  it('accepts a request that forces a new report', () => {
    expect(validateJobRequest({ kind: 'usage', force: true })).toEqual({ kind: 'usage', force: true });
  });

  it('refuses a request that does not name the report', () => {
    const details = detailsOf({});

    expect(details.map((detail) => detail.field)).toEqual(['kind']);
    expect(details.map((detail) => detail.message)).toEqual(['must name the report the job is for']);
  });

  it('refuses a report the service does not make', () => {
    const details = detailsOf({ kind: 'spending' });

    expect(details.map((detail) => detail.message)).toEqual(['must be one of usage']);
  });

  it('refuses a body that is not an object', () => {
    expect(() => validateJobRequest('a job')).toThrow(ValidationFailedError);
    expect(() => validateJobRequest(['a job'])).toThrow(ValidationFailedError);
    expect(() => validateJobRequest(undefined)).toThrow(ValidationFailedError);
  });

  it('refuses a member that is not a field of a job request', () => {
    const details = detailsOf({ kind: 'usage', ownerId: 'someone else' });

    expect(details.map((detail) => detail.message)).toEqual(['is not a field of a job request']);
  });

  it('refuses a force that is not a boolean', () => {
    const details = detailsOf({ kind: 'usage', force: 'yes' });

    expect(details.map((detail) => detail.message)).toEqual(['must be true or false']);
  });

  it('names every offending member in one refusal', () => {
    const details = detailsOf({ force: 'yes' });

    expect(details.map((detail) => detail.field).sort()).toEqual(['force', 'kind']);
  });
});
