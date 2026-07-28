import { buildJobFixture, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';

const failingRenderer = {
  render: () => Promise.reject(new Error('the renderer could not draw the document')),
};

describe('the worker draws the report that was admitted', () => {
  let fixture: JobFixture;
  let owner: string;

  beforeAll(async () => {
    fixture = await buildJobFixture();
    owner = await fixture.account('admitted-report@example.com');
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  it('fails the report it could not draw, and keeps the reason', async () => {
    await fixture.drain();

    const reports = new ReportRepository(fixture.dataSource);
    const admitted = await reports.record({
      id: 'c0ffee00-0000-4000-8000-000000000002',
      ownerId: owner,
      kind: 'usage',
      day: '2026-10-21',
      periodFrom: new Date('2026-09-21T00:00:00.000Z'),
      periodTo: new Date('2026-10-22T00:00:00.000Z'),
      expiresAt: new Date('2027-01-19T00:00:00.000Z'),
      paramsHash: 'admitted2',
      forced: true,
      filePath: '',
      byteSize: 0,
      state: 'pending',
      failureReason: null,
      createdAt: new Date('2026-10-21T12:00:00.000Z'),
    });

    const job = await fixture.jobs.enqueue(
      owner,
      'report',
      { kind: 'usage', force: true, reportId: admitted.report.id },
      1,
    );

    await fixture.makeDue(job.id);
    await fixture.workerWith({}, failingRenderer).runOnce();

    await waitFor(async () => {
      const row = await fixture.reports.findById(owner, admitted.report.id);

      return row?.state === 'failed';
    });

    const row = await fixture.reports.findById(owner, admitted.report.id);

    expect(row?.failureReason).not.toBeNull();
    expect(row?.failureReason?.length).toBeGreaterThan(0);
  });

  it('draws the report the job names and makes it ready', async () => {
    await fixture.drain();

    const reports = new ReportRepository(fixture.dataSource);
    const admitted = await reports.record({
      id: 'c0ffee00-0000-4000-8000-000000000001',
      ownerId: owner,
      kind: 'usage',
      day: '2026-10-20',
      periodFrom: new Date('2026-09-20T00:00:00.000Z'),
      periodTo: new Date('2026-10-21T00:00:00.000Z'),
      expiresAt: new Date('2027-01-19T00:00:00.000Z'),
      paramsHash: 'admitted1',
      forced: true,
      filePath: '',
      byteSize: 0,
      state: 'pending',
      failureReason: null,
      createdAt: new Date('2026-10-20T12:00:00.000Z'),
    });

    const job = await fixture.jobs.enqueue(
      owner,
      'report',
      { kind: 'usage', force: true, reportId: admitted.report.id },
      3,
    );

    await fixture.makeDue(job.id);
    await fixture.worker.runOnce();

    await waitFor(async () => {
      const row = await fixture.reports.findById(owner, admitted.report.id);

      return row?.state === 'ready';
    });

    const row = await fixture.reports.findById(owner, admitted.report.id);

    expect(row?.state).toBe('ready');
    expect(row?.byteSize).toBeGreaterThan(0);
    expect(row?.filePath).not.toBe('');
  });
});
