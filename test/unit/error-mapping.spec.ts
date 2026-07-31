import { mapException } from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';

const REQUEST = { headers: {}, method: 'POST', originalUrl: '/api/v1/job-schedules' };

function aDriverError(constraint: string): Error {
  const error = new Error('duplicate key value violates unique constraint') as Error & {
    driverError: { code: string; constraint: string };
  };

  error.driverError = { code: '23505', constraint };

  return error;
}

describe('the mapping of a database refusal', () => {
  it('answers a duplicate schedule with the published conflict code', () => {
    const mapped = mapException(aDriverError('job_schedules_owner_name_unique'), REQUEST, new RouteCatalog());

    expect(mapped.code).toBe('schedule_already_exists');
    expect(mapped.retryAfterSeconds).toBeUndefined();
  });

  it('answers a duplicate account with the published conflict code', () => {
    const mapped = mapException(aDriverError('users_email_lower_key'), REQUEST, new RouteCatalog());

    expect(mapped.code).toBe('email_already_registered');
  });

  it('leaves an unknown unique violation to the internal error', () => {
    const mapped = mapException(aDriverError('something_else_unique'), REQUEST, new RouteCatalog());

    expect(mapped.code).toBe('internal_error');
  });
});
