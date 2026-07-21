import { parseJobListing } from '../../src/capabilities/task-management/jobs/job-listing';
import { parseReportListing } from '../../src/capabilities/task-management/reporting/report-listing';
import { reportParamsHash } from '../../src/capabilities/task-management/reporting/report-params';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the pages a caller asks for', () => {
  it('reads the page of the reports the same way as the page of the work', () => {
    expect(parseReportListing({})).toEqual({ kind: null, page: 1, pageSize: 20 });
    expect(parseJobListing({})).toEqual({ state: null, page: 1, pageSize: 20 });
  });

  it('refuses a page that is not a page', () => {
    for (const listing of [parseReportListing, parseJobListing]) {
      expect(() => listing({ page: '0' })).toThrow(ValidationFailedError);
      expect(() => listing({ pageSize: '101' })).toThrow(ValidationFailedError);
      expect(() => listing({ order: 'desc' })).toThrow(ValidationFailedError);
      expect(() => listing('a page')).toThrow(ValidationFailedError);
    }
  });

  it('reads the kind of the report and the state of the work', () => {
    expect(parseReportListing({ kind: 'usage' }).kind).toBe('usage');
    expect(parseJobListing({ state: 'failed' }).state).toBe('failed');
  });

  it('refuses a kind and a state the service does not know', () => {
    expect(() => parseReportListing({ kind: 'digest' })).toThrow(ValidationFailedError);
    expect(() => parseJobListing({ state: 'waiting' })).toThrow(ValidationFailedError);
  });
});

describe('the fingerprint of the shape of a report', () => {
  const from = new Date('2026-10-01T00:00:00.000Z');
  const to = new Date('2026-10-08T00:00:00.000Z');

  it('is the same for the same shape', () => {
    expect(reportParamsHash('usage', from, to)).toBe(reportParamsHash('usage', from, to));
  });

  it('is another for another period', () => {
    expect(reportParamsHash('usage', from, to)).not.toBe(
      reportParamsHash('usage', from, new Date('2026-10-09T00:00:00.000Z')),
    );
  });

  it('is another for another kind', () => {
    expect(reportParamsHash('usage', from, to)).not.toBe(reportParamsHash('operations' as never, from, to));
  });
});
