import type { DataSource } from 'typeorm';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import { ReportMaintenance } from '../../src/capabilities/task-management/reporting/report-maintenance';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildTestDataSource } from '../support/database';

describe('the housekeeping of the service', () => {
  let dataSource: DataSource;
  let reports: ReportRepository;
  let files: ReportFileStore;
  let maintenance: ReportMaintenance;
  let owner: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    reports = new ReportRepository(dataSource);
    files = new ReportFileStore(loadConfiguration());
    maintenance = new ReportMaintenance(reports, files);

    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['report-maintenance@example.com', 'hash'],
    );
    owner = (rows[0] as { id: string }).id;
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('lets go of the document of a report that has expired and keeps the row', async () => {
    const registration = await reports.record({
      id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
      ownerId: owner,
      kind: 'usage',
      day: '2026-10-20',
      periodFrom: new Date('2026-09-20T00:00:00.000Z'),
      periodTo: new Date('2026-10-21T00:00:00.000Z'),
      expiresAt: new Date('2026-10-20T00:00:00.000Z'),
      paramsHash: 'expired1',
      forced: true,
      filePath: files.pathFor('5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b'),
      byteSize: 8,
      state: 'ready',
      failureReason: null,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
    });

    await files.write(registration.report.id, Buffer.from('%PDF-1.4 the report'));

    expect(await files.exists(registration.report.id)).toBe(true);

    const expired = await maintenance.expire(new Date('2026-10-22T00:00:00.000Z'));

    expect(expired).toBeGreaterThan(0);
    expect(await files.exists(registration.report.id)).toBe(false);

    const rows = await dataSource.query<{ state: string }[]>('SELECT state FROM reports WHERE id = $1', [
      registration.report.id,
    ]);

    expect(rows[0]?.state).toBe('expired');
  });

  it('removes a document that no report points at', async () => {
    const left = 'a0000000-0000-4000-8000-00000000aaaa';

    await files.write(left, Buffer.from('%PDF-1.4 a document that was left over'));

    const orphans = await maintenance.reconcile();

    expect(orphans).toBeGreaterThan(0);
    expect(await files.exists(left)).toBe(false);
  });

  it('keeps the document of a report that is still held', async () => {
    const kept = 'b0000000-0000-4000-8000-00000000bbbb';

    await reports.record({
      id: kept,
      ownerId: owner,
      kind: 'usage',
      day: '2026-10-20',
      periodFrom: new Date('2026-09-20T00:00:00.000Z'),
      periodTo: new Date('2026-10-21T00:00:00.000Z'),
      expiresAt: new Date('2027-01-19T00:00:00.000Z'),
      paramsHash: 'kept0001',
      forced: true,
      filePath: files.pathFor(kept),
      byteSize: 8,
      state: 'ready',
      failureReason: null,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
    });
    await files.write(kept, Buffer.from('%PDF-1.4 the report'));

    await maintenance.run(new Date('2026-10-22T00:00:00.000Z'));

    expect(await files.exists(kept)).toBe(true);

    await files.remove(kept);
  });
});
