import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import type { ReportRow } from '../../src/capabilities/task-management/reporting/report-mapping';
import { QueryFailedError } from 'typeorm';
import type { DataSource } from 'typeorm';

const REPORT_ROW = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  owner_id: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  period_from: new Date('2026-09-20T00:00:00.000Z'),
  period_to: new Date('2026-10-21T00:00:00.000Z'),
  expires_at: new Date('2027-01-19T00:00:00.000Z'),
  params_hash: 'a1b2c3d4',
  forced: false,
  file_path: '/tmp/a-report.pdf',
  byte_size: 4096,
  state: 'ready',
  created_at: new Date('2026-10-20T12:00:00.000Z'),
} as unknown as ReportRow;

function aDataSource(answers: readonly unknown[]): { readonly dataSource: DataSource; readonly query: jest.Mock } {
  const query = jest.fn();

  for (const answer of answers) {
    if (answer instanceof Error) {
      query.mockRejectedValueOnce(answer);
      continue;
    }

    query.mockResolvedValueOnce(answer);
  }

  return { dataSource: { query } as unknown as DataSource, query };
}

describe('the record of a report', () => {
  it('is refused by the database when the shape is already there', async () => {
    const violation = new QueryFailedError('duplicate key', [], new Error('duplicate key'));
    (violation as unknown as { driverError: { code: string } }).driverError = { code: '23505' };

    const { dataSource, query } = aDataSource([violation, [REPORT_ROW]]);
    const repository = new ReportRepository(dataSource);

    const registration = await repository.record({
      id: REPORT_ROW.id,
      ownerId: REPORT_ROW.owner_id,
      kind: 'usage',
      day: REPORT_ROW.day,
      periodFrom: REPORT_ROW.period_from,
      periodTo: REPORT_ROW.period_to,
      expiresAt: REPORT_ROW.expires_at,
      paramsHash: REPORT_ROW.params_hash,
      forced: false,
      filePath: REPORT_ROW.file_path,
      byteSize: REPORT_ROW.byte_size,
      state: 'ready',
      failureReason: null,
      createdAt: REPORT_ROW.created_at,
    });

    expect(registration.created).toBe(false);
    expect(registration.report.id).toBe(REPORT_ROW.id);
    expect(String(query.mock.calls[1]?.[0])).toContain('params_hash = $4');
  });

  it('is refused by the service when the failure is another one', async () => {
    const violation = new QueryFailedError('the disk is full', [], new Error('the disk is full'));
    (violation as unknown as { driverError: { code: string } }).driverError = { code: '53100' };

    const { dataSource } = aDataSource([violation]);

    await expect(
      new ReportRepository(dataSource).record({
        id: REPORT_ROW.id,
        ownerId: REPORT_ROW.owner_id,
        kind: 'usage',
        day: REPORT_ROW.day,
        periodFrom: REPORT_ROW.period_from,
        periodTo: REPORT_ROW.period_to,
        expiresAt: REPORT_ROW.expires_at,
        paramsHash: REPORT_ROW.params_hash,
        forced: false,
        filePath: REPORT_ROW.file_path,
        byteSize: REPORT_ROW.byte_size,
        state: 'ready',
        failureReason: null,
        createdAt: REPORT_ROW.created_at,
      }),
    ).rejects.toThrow(QueryFailedError);
  });
});
