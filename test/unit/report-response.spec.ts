import { toReportResponse } from '../../src/capabilities/task-management/reporting/report-response';
import type { Report } from '../../src/capabilities/task-management/reporting/report';

const REPORT: Report = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  ownerId: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  periodFrom: new Date('2026-09-20T00:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  expiresAt: new Date('2027-01-19T00:00:00.000Z'),
  paramsHash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
  forced: false,
  filePath: '/var/lib/postgresql/data/strata-reports/0d2f6a1c-1111-2222-3333-444455556666.pdf',
  byteSize: 4096,
  state: 'ready',
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
};

describe('the report response', () => {
  it('carries the identity of the report and the link the document is served from', () => {
    const response = toReportResponse(REPORT);

    expect(response.id).toBe(REPORT.id);
    expect(response.kind).toBe('usage');
    expect(response.day).toBe('2026-10-20');
    expect(response.file).toBe(`/api/v1/reports/${REPORT.id}/file`);
    expect(response.generatedAt).toBe('2026-10-20T12:00:00.000Z');
    expect(response.byteSize).toBe(4096);
    expect(response.period.from).toBe('2026-09-20T00:00:00.000Z');
    expect(response.period.to).toBe('2026-10-21T00:00:00.000Z');
    expect(response.state).toBe('ready');
    expect(response.expiresAt).toBe('2027-01-19T00:00:00.000Z');
  });

  it('never carries the document itself', () => {
    expect(Object.keys(toReportResponse(REPORT)).sort()).toEqual([
      'byteSize',
      'day',
      'expiresAt',
      'failureReason',
      'file',
      'generatedAt',
      'id',
      'kind',
      'period',
      'state',
    ]);
  });
});
