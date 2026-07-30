import { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import type { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import type { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import type { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';

import type { Report } from '../../src/capabilities/task-management/reporting/report';
import { aServiceConfiguration } from '../support/service-configuration';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

const PERIOD = {
  from: new Date('2026-09-20T00:00:00.000Z'),
  to: new Date('2026-10-21T00:00:00.000Z'),
};

const REPORT: Report = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  ownerId: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  periodFrom: PERIOD.from,
  periodTo: PERIOD.to,
  expiresAt: new Date('2027-01-19T00:00:00.000Z'),
  paramsHash: 'a1b2c3d4',
  forced: false,
  filePath: '/tmp/a-report.pdf',
  byteSize: 8,
  state: 'ready',
  failureReason: null,
  createdAt: new Date('2026-10-20T12:00:00.000Z'),
};

interface Harness {
  readonly maker: ReportMaker;
  readonly aggregate: jest.Mock;
  readonly write: jest.Mock;
  readonly remove: jest.Mock;
  readonly findByDay: jest.Mock;
  readonly record: jest.Mock;
  readonly render: jest.Mock;
}

function aMaker(existing: Report | null = null): Harness {
  const aggregate = jest.fn().mockResolvedValue({
    totals: {},
    breakdown: [],
    top_categories: [],
    entries: [],
    owner_email: 'demo@example.com',
  });
  const write = jest.fn().mockResolvedValue('/tmp/a-report.pdf');
  const remove = jest.fn().mockResolvedValue(undefined);
  const findByDay = jest.fn().mockResolvedValue(existing);
  const record = jest.fn().mockResolvedValue({ created: true, report: REPORT });
  const render = jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 the report'));

  const maker = new ReportMaker(
    { aggregate } as unknown as ReportAggregateRepository,
    { write, remove, pathFor: (id: string) => `/tmp/${id}.pdf` } as unknown as ReportFileStore,
    { findByDay, record } as unknown as ReportRepository,
    { render },
    aServiceConfiguration(),
    new MetricsService(),
  );
  return { maker, aggregate, write, remove, findByDay, record, render };
}

describe('the maker of the reports', () => {
  it('reads the period it is asked for', async () => {
    const { maker, aggregate } = aMaker();

    await maker.read('an-owner', 'usage', PERIOD);

    expect(aggregate).toHaveBeenCalledWith('an-owner', PERIOD.from, PERIOD.to);
  });

  it('finds the report of the shape the account already has', async () => {
    const { maker, findByDay } = aMaker(REPORT);

    const found = await maker.findOfTheShape('an-owner', 'usage', '2026-10-20', PERIOD);

    expect(found?.id).toBe(REPORT.id);
    expect(findByDay).toHaveBeenCalledWith('an-owner', 'usage', '2026-10-20', expect.any(String));
  });

  it('draws the document and writes it beside the reports', async () => {
    const { maker, render, write } = aMaker();

    const drawn = await maker.draw({
      kind: 'usage',
      generatedAt: new Date('2026-10-20T12:00:00.000Z'),
      periodFrom: PERIOD.from,
      periodTo: PERIOD.to,
      reportId: null,
      owner: 'demo@example.com',
      aggregate: {
        totals: {
          attempts: 0,
          succeeded: 0,
          repaired: 0,
          failed: 0,
          inputTokens: 0,
          outputTokens: 0,
          avgDurationMs: 0,
          p95DurationMs: 0,
          repairRate: 0,
          inputTokensPerThousand: 0,
          outputTokensPerThousand: 0,
          totalTokensPerThousand: 0,
        },
        previous: {
          attempts: 0,
          succeeded: 0,
          repaired: 0,
          failed: 0,
          inputTokens: 0,
          outputTokens: 0,
          avgDurationMs: 0,
          p95DurationMs: 0,
          repairRate: 0,
          inputTokensPerThousand: 0,
          outputTokensPerThousand: 0,
          totalTokensPerThousand: 0,
        },
        tasks: {
          tasks: 4,
          open: 2,
          inProgress: 1,
          inHand: 0,
          finished: 0,
          done: 1,
          highPriority: 1,
          classified: 3,
          withADueDate: 0,
          overdue: 0,
          archived: 0,
        },
        runs: {
          runs: 2,
          completed: 1,
          failed: 1,
          running: 0,
          averageDurationMs: 1500,
          p95DurationMs: 2000,
        },
        failingNodes: [{ nodeId: 'a-node', failures: 2 }],
        lateTasks: [],
        taskDays: [],
        breakdown: [],
        topCategories: [],
        entries: [],
      },
    });

    expect(render).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(drawn.reportId, expect.any(Buffer));
    expect(drawn.day).toBe('2026-10-20');
    expect(drawn.paramsHash).toHaveLength(32);
  });

  it('records the report and keeps the document when it is the first of its shape', async () => {
    const { maker, record, remove } = aMaker();

    const registration = await maker.record('an-owner', 'usage', false, {
      reportId: REPORT.id,
      filePath: '/tmp/a-report.pdf',
      byteSize: 8,
      day: '2026-10-20',
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: PERIOD.from.toISOString(),
      periodTo: PERIOD.to.toISOString(),
      paramsHash: 'a1b2c3d4',
    });

    expect(registration.created).toBe(true);
    expect(record).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('removes the document when the report of that shape is already there', async () => {
    const { maker, remove, record } = aMaker();

    record.mockResolvedValue({ created: false, report: REPORT });

    const registration = await maker.record('an-owner', 'usage', false, {
      reportId: REPORT.id,
      filePath: '/tmp/a-report.pdf',
      byteSize: 8,
      day: '2026-10-20',
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: PERIOD.from.toISOString(),
      periodTo: PERIOD.to.toISOString(),
      paramsHash: 'a1b2c3d4',
    });

    expect(registration.created).toBe(false);
    expect(remove).toHaveBeenCalledWith(REPORT.id);
  });
});
