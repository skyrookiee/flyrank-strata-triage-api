import { ReportMaintenance } from '../../src/capabilities/task-management/reporting/report-maintenance';
import type { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import type { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import type { Report } from '../../src/capabilities/task-management/reporting/report';

const REPORT: Report = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  ownerId: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  periodFrom: new Date('2026-09-20T00:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  expiresAt: new Date('2026-10-21T00:00:00.000Z'),
  paramsHash: 'a1b2c3d4',
  forced: false,
  filePath: '/tmp/a-report.pdf',
  byteSize: 8,
  state: 'ready',
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
};

interface Harness {
  readonly maintenance: ReportMaintenance;
  readonly remove: jest.Mock;
  readonly markExpired: jest.Mock;
  readonly allIds: jest.Mock;
  readonly findExpired: jest.Mock;
  readonly list: jest.Mock;
}

function aHarness(expired: readonly Report[] = [], onDisk: readonly string[] = []): Harness {
  const remove = jest.fn().mockResolvedValue(undefined);
  const markExpired = jest.fn().mockResolvedValue(undefined);
  const allIds = jest.fn().mockResolvedValue([REPORT.id]);
  const findExpired = jest.fn().mockResolvedValue(expired);
  const list = jest.fn().mockResolvedValue(onDisk);

  const reports = { findExpired, markExpired, allIds } as unknown as ReportRepository;
  const files = { remove, list } as unknown as ReportFileStore;

  return { maintenance: new ReportMaintenance(reports, files), remove, markExpired, allIds, findExpired, list };
}

describe('the housekeeping of the service', () => {
  it('lets go of the reports whose moment of expiry has passed', async () => {
    const { maintenance, remove, markExpired } = aHarness([REPORT]);

    const expired = await maintenance.expire(new Date('2026-10-22T00:00:00.000Z'));

    expect(expired).toBe(1);
    expect(remove).toHaveBeenCalledWith(REPORT.id);
    expect(markExpired).toHaveBeenCalledWith(REPORT.id);
  });

  it('lets go of nothing when every report is still held', async () => {
    const { maintenance, remove } = aHarness([]);

    expect(await maintenance.expire(new Date('2026-10-22T00:00:00.000Z'))).toBe(0);
    expect(remove).not.toHaveBeenCalled();
  });

  it('removes the documents that no report points at', async () => {
    const { maintenance, remove } = aHarness([], ['0d2f6a1c-1111-2222-3333-444455556666', 'a-left-over']);

    const orphans = await maintenance.reconcile();

    expect(orphans).toBe(1);
    expect(remove).toHaveBeenCalledWith('a-left-over');
    expect(remove).not.toHaveBeenCalledWith(REPORT.id);
  });

  it('does both when it runs', async () => {
    const { maintenance } = aHarness([REPORT], ['a-left-over']);

    const outcome = await maintenance.run(new Date('2026-10-22T00:00:00.000Z'));

    expect(outcome).toEqual({ expired: 1, orphans: 1 });
  });
});
