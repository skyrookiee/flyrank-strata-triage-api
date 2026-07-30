import {
  fromStoredReport,
  toReportAggregate,
  toReportData,
} from '../../src/capabilities/task-management/reporting/report-data';
import type { ReportAggregateRow } from '../../src/capabilities/task-management/reporting/report-data';

const ROW: ReportAggregateRow = {
  totals: {
    attempts: 6,
    succeeded: 3,
    repaired: 2,
    failed: 1,
    input_tokens: 1200,
    output_tokens: 300,
    avg_duration_ms: 150,
    p95_duration_ms: 400,
  },
  previous: {
    attempts: 6,
    succeeded: 3,
    repaired: 2,
    failed: 1,
    input_tokens: 1200,
    output_tokens: 300,
    avg_duration_ms: 150,
    p95_duration_ms: 400,
  },
  breakdown: [
    { day: '2026-10-10', attempts: 4, answered: 3, input_tokens: 900, output_tokens: 200 },
    { day: '2026-10-11', attempts: 2, answered: 2, input_tokens: 300, output_tokens: 100 },
  ],
  top_categories: [
    { category: 'bug', attempts: 5, input_tokens: 1000, output_tokens: 250 },
    { category: 'documentation', attempts: 1, input_tokens: 200, output_tokens: 50 },
  ],
  entries: [
    {
      id: '0d2f6a1c-1111-2222-3333-444455556666',
      status: 'success',
      category: 'bug',
      model: 'a-model',
      created_at: '2026-10-10T10:00:00.000Z',
      input_tokens: 900,
      output_tokens: 200,
      duration_ms: 120,
    },
  ],
  owner_email: 'demo@example.com',
  tasks_finished: { tasks_finished: 1 },
  tasks: {
    tasks: 4,
    open_tasks: 2,
    tasks_in_progress: 1,
    in_hand_tasks: 3,
    tasks_done: 1,
    high_priority: 1,
    classified_tasks: 3,
    tasks_with_a_due_date: 2,
    overdue_tasks: 1,
    archived_tasks: 1,
  },
  runs: {
    runs: 2,
    completed_runs: 1,
    failed_runs: 1,
    running_runs: 0,
    avg_run_ms: 1500,
    p95_run_ms: 2000,
  },
  failing_nodes: [{ node_id: 'a-node', failures: 2 }],
  late_tasks: [],
  tasks_by_day: [],
};

describe('the report data', () => {
  it('keeps the totals the query counted', () => {
    const aggregate = toReportAggregate(ROW);

    expect(aggregate.totals.attempts).toBe(6);
    expect(aggregate.totals.succeeded).toBe(3);
    expect(aggregate.totals.repaired).toBe(2);
    expect(aggregate.totals.failed).toBe(1);
    expect(aggregate.totals.inputTokens).toBe(1200);
    expect(aggregate.totals.outputTokens).toBe(300);
    expect(aggregate.totals.avgDurationMs).toBe(150);
    expect(aggregate.totals.p95DurationMs).toBe(400);
  });

  it('reports the repair rate as the share of the usable answers that needed a repair', () => {
    expect(toReportAggregate(ROW).totals.repairRate).toBe(0.4);
  });

  it('keeps the breakdown in the order the query returned it', () => {
    const breakdown = toReportAggregate(ROW).breakdown;

    expect(breakdown).toHaveLength(2);
    expect(breakdown[0]?.day).toBe('2026-10-10');
    expect(breakdown[0]?.attempts).toBe(4);
    expect(breakdown[0]?.answered).toBe(3);
    expect(breakdown[1]?.day).toBe('2026-10-11');
    expect(breakdown[1]?.attempts).toBe(2);
  });

  it('keeps the top categories in the order the query returned them', () => {
    const categories = toReportAggregate(ROW).topCategories;

    expect(categories).toHaveLength(2);
    expect(categories[0]?.category).toBe('bug');
    expect(categories[0]?.attempts).toBe(5);
    expect(categories[1]?.category).toBe('documentation');
  });

  it('turns the entry timestamp into a date', () => {
    const entry = toReportAggregate(ROW).entries[0];

    expect(entry?.createdAt.toISOString()).toBe('2026-10-10T10:00:00.000Z');
  });

  it('keeps the entry the way the query returned it', () => {
    const entry = toReportAggregate(ROW).entries[0];

    expect(entry?.id).toBe('0d2f6a1c-1111-2222-3333-444455556666');
    expect(entry?.status).toBe('success');
    expect(entry?.category).toBe('bug');
    expect(entry?.model).toBe('a-model');
    expect(entry?.inputTokens).toBe(900);
    expect(entry?.outputTokens).toBe(200);
    expect(entry?.durationMs).toBe(120);
  });

  it('leaves a measurement that was never taken absent rather than zero', () => {
    const row: ReportAggregateRow = {
      ...ROW,
      entries: [
        {
          id: '0d2f6a1c-1111-2222-3333-444455556666',
          status: 'success',
          category: null,
          model: 'a-model',
          created_at: '2026-10-10T10:00:00.000Z',
          input_tokens: null,
          output_tokens: null,
          duration_ms: null,
        },
      ],
    };

    const entry = toReportAggregate(row).entries[0];

    expect(entry?.inputTokens).toBeNull();
    expect(entry?.outputTokens).toBeNull();
    expect(entry?.durationMs).toBeNull();
    expect(entry?.category).toBeNull();
  });

  it('reports an account with no attempt as empty lists and zeroed totals', () => {
    const aggregate = toReportAggregate({
      totals: {
        attempts: 0,
        succeeded: 0,
        repaired: 0,
        failed: 0,
        input_tokens: 0,
        output_tokens: 0,
        avg_duration_ms: 0,
        p95_duration_ms: 0,
      },
      previous: {
        attempts: 0,
        succeeded: 0,
        repaired: 0,
        failed: 0,
        input_tokens: 0,
        output_tokens: 0,
        avg_duration_ms: 0,
        p95_duration_ms: 0,
      },
      breakdown: [],
      top_categories: [],
      entries: [],
      owner_email: null,
      tasks: null,
      tasks_finished: null,
      runs: null,
      failing_nodes: [],
      late_tasks: [],
      tasks_by_day: [],
    });

    expect(aggregate.totals.attempts).toBe(0);
    expect(aggregate.totals.repairRate).toBe(0);
    expect(aggregate.breakdown).toEqual([]);
    expect(aggregate.topCategories).toEqual([]);
    expect(aggregate.entries).toEqual([]);
  });

  it('keeps the period with the aggregate the renderer draws', () => {
    const data = toReportData({
      kind: 'usage',

      row: ROW,
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: '2026-09-20T12:00:00.000Z',
      periodTo: '2026-10-20T12:00:00.000Z',
    });

    expect(data.generatedAt.toISOString()).toBe('2026-10-20T12:00:00.000Z');
    expect(data.periodFrom.toISOString()).toBe('2026-09-20T12:00:00.000Z');
    expect(data.periodTo.toISOString()).toBe('2026-10-20T12:00:00.000Z');
    expect(data.aggregate.totals.attempts).toBe(6);
    expect(data.owner).toBe('demo@example.com');
    expect(data.reportId).toBeNull();
  });

  it('reads the stored data back, and refuses what it cannot read', () => {
    const stored = {
      kind: 'usage',

      row: ROW,
      generatedAt: '2026-10-20T12:00:00.000Z',
      periodFrom: '2026-09-20T12:00:00.000Z',
      periodTo: '2026-10-20T12:00:00.000Z',
    };

    const read = fromStoredReport(JSON.parse(JSON.stringify(stored)) as unknown);

    expect(read?.row).toEqual(ROW);
    expect(read?.generatedAt).toBe('2026-10-20T12:00:00.000Z');

    expect(fromStoredReport(null)).toBeNull();
    expect(fromStoredReport('a moment')).toBeNull();
    expect(fromStoredReport({ ...stored, row: null })).toBeNull();
    expect(fromStoredReport({ ...stored, row: { totals: {} } })).toBeNull();
    expect(fromStoredReport({ ...stored, generatedAt: 'not a moment' })).toBeNull();
    expect(fromStoredReport({ ...stored, periodFrom: 42 })).toBeNull();
  });
});
