import { validateReportRequest } from '../../src/capabilities/task-management/reporting/report-request';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const NO_PERIOD = { from: null, to: null, days: null };

describe('the report request', () => {
  function detailsOf(body: unknown): readonly { field: string; message: string }[] {
    try {
      validateReportRequest(body);
    } catch (error) {
      return (error as ValidationFailedError).details ?? [];
    }

    return [];
  }

  it('asks for the report of the thirty days when the body is empty', () => {
    expect(validateReportRequest(undefined)).toEqual({
      force: false,
      kind: 'usage',
      period: NO_PERIOD,
      later: false,
    });
    expect(validateReportRequest(null)).toEqual({
      force: false,
      kind: 'usage',
      period: NO_PERIOD,
      later: false,
    });
    expect(validateReportRequest({})).toEqual({
      force: false,
      kind: 'usage',
      period: NO_PERIOD,
      later: false,
    });
  });

  it('accepts a request that forces a new report', () => {
    expect(validateReportRequest({ force: true })).toEqual({
      force: true,
      kind: 'usage',
      period: NO_PERIOD,
      later: false,
    });
    expect(validateReportRequest({ force: false })).toEqual({
      force: false,
      kind: 'usage',
      period: NO_PERIOD,
      later: false,
    });
  });

  it('accepts the wish that the report is drawn later', () => {
    expect(validateReportRequest({ later: true }).later).toBe(true);
  });

  it('refuses a wish that is not a wish', () => {
    expect(() => validateReportRequest({ later: 'yes' })).toThrow(ValidationFailedError);
  });

  it('accepts the kind of report the caller names', () => {
    expect(validateReportRequest({ kind: 'operations' }).kind).toBe('operations');
    expect(validateReportRequest({ kind: 'combined' }).kind).toBe('combined');
  });

  it('refuses a kind the service does not make', () => {
    expect(detailsOf({ kind: 'digest' }).map((detail) => detail.field)).toEqual(['kind']);
  });

  it('accepts the period the caller names', () => {
    const request = validateReportRequest({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' });

    expect(request.period.from?.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(request.period.to?.toISOString()).toBe('2026-10-08T00:00:00.000Z');
  });

  it('accepts the number of days the caller names', () => {
    expect(validateReportRequest({ days: 7 }).period.days).toBe(7);
  });

  it('refuses a body that is not an object', () => {
    expect(() => validateReportRequest('a report')).toThrow(ValidationFailedError);
    expect(() => validateReportRequest(['a report'])).toThrow(ValidationFailedError);
  });

  it('refuses a member that is not a field of a report request', () => {
    const details = detailsOf({ kind: 'usage', digest: 'a digest' });

    expect(details.map((detail) => detail.message)).toEqual(['is not a field of a report request']);
  });

  it('refuses a force that is not a boolean', () => {
    const details = detailsOf({ force: 'yes' });

    expect(details.map((detail) => detail.message)).toEqual(['must be true or false']);
  });

  it('refuses a period that is not a moment', () => {
    expect(detailsOf({ from: 'yesterday' }).map((detail) => detail.field)).toEqual(['from']);
    expect(detailsOf({ to: 'tomorrow' }).map((detail) => detail.field)).toEqual(['to']);
  });

  it('refuses a number of days that is not a number of days', () => {
    expect(detailsOf({ days: 0 }).map((detail) => detail.field)).toEqual(['days']);
    expect(detailsOf({ days: 91 }).map((detail) => detail.field)).toEqual(['days']);
    expect(detailsOf({ days: 1.5 }).map((detail) => detail.field)).toEqual(['days']);
  });

  it('reads the days and the period of a request together', () => {
    const request = validateReportRequest({ days: 7, from: '2026-10-01T00:00:00.000Z' });

    expect(request.period.days).toBe(7);
    expect(request.period.from?.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });

  it('names every offending member in one refusal', () => {
    const details = detailsOf({ force: 'yes', kind: 'digest' });

    expect(details.map((detail) => detail.field).sort()).toEqual(['force', 'kind']);
  });
});
