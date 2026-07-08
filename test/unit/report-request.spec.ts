import { validateReportRequest } from '../../src/capabilities/task-management/reporting/report-request';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the report request', () => {
  function detailsOf(body: unknown): readonly { field: string; message: string }[] {
    try {
      validateReportRequest(body);
    } catch (error) {
      return (error as ValidationFailedError).details ?? [];
    }

    return [];
  }

  it('asks for the report of the day when the body is empty', () => {
    expect(validateReportRequest(undefined)).toEqual({ force: false });
    expect(validateReportRequest(null)).toEqual({ force: false });
    expect(validateReportRequest({})).toEqual({ force: false });
  });

  it('accepts a request that forces a new report', () => {
    expect(validateReportRequest({ force: true })).toEqual({ force: true });
    expect(validateReportRequest({ force: false })).toEqual({ force: false });
  });

  it('refuses a body that is not an object', () => {
    expect(() => validateReportRequest('a report')).toThrow(ValidationFailedError);
    expect(() => validateReportRequest(['a report'])).toThrow(ValidationFailedError);
  });

  it('refuses a member that is not a field of a report request', () => {
    const details = detailsOf({ kind: 'usage' });

    expect(details.map((detail) => detail.message)).toEqual(['is not a field of a report request']);
  });

  it('refuses a force that is not a boolean', () => {
    const details = detailsOf({ force: 'yes' });

    expect(details.map((detail) => detail.message)).toEqual(['must be true or false']);
  });

  it('names every offending member in one refusal', () => {
    const details = detailsOf({ force: 'yes', kind: 'usage' });

    expect(details.map((detail) => detail.field).sort()).toEqual(['force', 'kind']);
  });
});
