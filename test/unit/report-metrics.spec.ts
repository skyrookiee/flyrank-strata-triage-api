import {
  attentionOf,
  formatDuration,
  formatShare,
  formatSpan,
  observationsOf,
  reportMetrics,
  share,
} from '../../src/capabilities/task-management/reporting/report-metrics';
import type { ReportAggregate } from '../../src/capabilities/task-management/reporting/report-data';

const AGGREGATE: ReportAggregate = {
  totals: {
    attempts: 10,
    succeeded: 7,
    repaired: 1,
    failed: 2,
    inputTokens: 1200,
    outputTokens: 300,
    avgDurationMs: 1500,
    p95DurationMs: 2400,
    repairRate: 0.13,
    inputTokensPerThousand: 120,
    outputTokensPerThousand: 30,
    totalTokensPerThousand: 150,
  },
  previous: {
    attempts: 10,
    succeeded: 7,
    repaired: 1,
    failed: 2,
    inputTokens: 1200,
    outputTokens: 300,
    avgDurationMs: 1500,
    p95DurationMs: 2400,
    repairRate: 0.13,
    inputTokensPerThousand: 120,
    outputTokensPerThousand: 30,
    totalTokensPerThousand: 150,
  },
  breakdown: [
    { day: '2026-10-10', attempts: 4, answered: 4, inputTokens: 500, outputTokens: 100 },
    { day: '2026-10-11', attempts: 9, answered: 6, inputTokens: 700, outputTokens: 200 },
  ],
  tasks: {
    tasks: 4,
    open: 2,
    inProgress: 1,
    inHand: 0,
    finished: 0,
    done: 1,
    highPriority: 1,
    classified: 3,
    withADueDate: 3,
    overdue: 2,
    archived: 1,
  },
  runs: { runs: 2, completed: 1, failed: 1, running: 0, averageDurationMs: 1500, p95DurationMs: 2000 },
  failingNodes: [{ nodeId: 'a-node', failures: 2 }],
  lateTasks: [],
  taskDays: [],
  topCategories: [
    { category: 'bug', attempts: 6, inputTokens: 700, outputTokens: 180 },
    { category: 'feature', attempts: 4, inputTokens: 500, outputTokens: 120 },
  ],
  entries: [
    {
      id: '0d2f6a1c-1111-2222-3333-444455556666',
      status: 'success',
      category: 'bug',
      model: 'a-model',
      createdAt: new Date('2026-10-10T10:00:00.000Z'),
      inputTokens: 120,
      outputTokens: 30,
      durationMs: 1500,
    },
  ],
};

describe('the metrics of the report', () => {
  it('counts the share of the attempts that ended in an answer', () => {
    expect(reportMetrics(AGGREGATE).successRate).toBe(80);
  });

  it('counts the share of the attempts that failed', () => {
    expect(reportMetrics(AGGREGATE).failureRate).toBe(20);
  });

  it('counts the tokens the period cost', () => {
    expect(reportMetrics(AGGREGATE).totalTokens).toBe(1500);
  });

  it('names the busiest day of the period', () => {
    expect(reportMetrics(AGGREGATE).busiestDay?.day).toBe('2026-10-11');
  });

  it('names the category the most attempts were made for', () => {
    expect(reportMetrics(AGGREGATE).topCategory?.category).toBe('bug');
  });

  it('says the table of attempts does not hold every attempt', () => {
    const metrics = reportMetrics(AGGREGATE);

    expect(metrics.truncated).toBe(true);
    expect(metrics.shownEntries).toBe(1);
    expect(metrics.totalEntries).toBe(10);
  });

  it('says the table of attempts holds every attempt', () => {
    const metrics = reportMetrics({
      ...AGGREGATE,
      entries: Array.from({ length: 10 }, () => AGGREGATE.entries[0] as never),
    });

    expect(metrics.truncated).toBe(false);
  });

  it('says a period with nothing in it holds nothing', () => {
    const metrics = reportMetrics({
      ...AGGREGATE,
      totals: { ...AGGREGATE.totals, attempts: 0, succeeded: 0, repaired: 0, failed: 0 },
      breakdown: [],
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
      topCategories: [],
      entries: [],
    });

    expect(metrics.successRate).toBe(0);
    expect(metrics.failureRate).toBe(0);
    expect(observationsOf({ kind: 'usage' } as never, metrics)).toEqual([
      'No classification attempts were recorded in this period.',
    ]);
  });

  it('says what the period held', () => {
    const observations = observationsOf({ kind: 'usage' } as never, reportMetrics(AGGREGATE));

    expect(observations[0]).toContain('11 Oct 2026 was the busiest day');
    expect(observations[1]).toContain('Bug was the most classified category');
    expect(observations[2]).toContain('8 of 10 attempts ended in an answer');
    expect(observations[4]).toContain('1.50 s');
  });

  it('compares the period with the window before it', () => {
    const metrics = reportMetrics({ ...AGGREGATE, previous: { ...AGGREGATE.totals, attempts: 8 } });

    expect(metrics.comparison.previousAttempts).toBe(8);
    expect(metrics.comparison.attemptChange).toBeCloseTo(25);
    expect(metrics.comparison.empty).toBe(false);
  });

  it('has no share to compare with when the window before held nothing', () => {
    const metrics = reportMetrics({ ...AGGREGATE, previous: { ...AGGREGATE.totals, attempts: 0 } });

    expect(metrics.comparison.attemptChange).toBeNull();
    expect(metrics.comparison.empty).toBe(true);
  });

  it('says the period held fewer attempts than the period before', () => {
    const metrics = reportMetrics({ ...AGGREGATE, previous: { ...AGGREGATE.totals, attempts: 20 } });
    const observations = observationsOf({ kind: 'usage' } as never, metrics);

    expect(observations.join('\n')).toContain('The period held 50% fewer attempts than the period before.');
  });

  it('says what a reader should attend to', () => {
    const metrics = reportMetrics({
      ...AGGREGATE,
      tasks: { ...AGGREGATE.tasks, overdue: 3, withADueDate: 7 },
      runs: { ...AGGREGATE.runs, failed: 2 },
    });

    const report = { kind: 'operations' } as never;
    const lines = attentionOf(report, metrics).join('\n');

    expect(lines).toContain('3 of the tasks are late');
    expect(lines).toContain('2 of the 2 workflow runs failed');
  });

  it('has nothing to attend to when the period held nothing', () => {
    const metrics = reportMetrics({
      ...AGGREGATE,
      totals: { ...AGGREGATE.totals, attempts: 0, succeeded: 0, repaired: 0, failed: 0, repairRate: 0 },
      tasks: { ...AGGREGATE.tasks, overdue: 0 },
      runs: { ...AGGREGATE.runs, failed: 0 },
    });

    expect(attentionOf({ kind: 'operations' } as never, metrics)).toEqual([]);
  });

  it('says what the period held of the work', () => {
    const metrics = reportMetrics({
      ...AGGREGATE,
      tasks: { ...AGGREGATE.tasks, tasks: 6, finished: 2, overdue: 3 },
      runs: { ...AGGREGATE.runs, runs: 4, failed: 1 },
      taskDays: [
        { day: '2026-10-19', tasks: 2 },
        { day: '2026-10-20', tasks: 5 },
      ],
    });
    const lines = observationsOf({ kind: 'operations' } as never, metrics).join('\n');

    expect(lines).toContain('2 tasks were finished in the period');
    expect(lines).toContain('3 tasks of the period are late');
    expect(lines).toContain('4 workflow runs were made, of which 1 failed');
    expect(lines).toContain('20 Oct 2026 was the busiest day of the work, with 5 tasks made');
  });

  it('writes a span of time in the unit a person reads', () => {
    expect(formatSpan(2 * 86_400_000)).toBe('2 days');
    expect(formatSpan(86_400_000)).toBe('1 day');
    expect(formatSpan(3 * 3_600_000)).toBe('3 hours');
    expect(formatSpan(3_600_000)).toBe('1 hour');
    expect(formatSpan(45 * 60_000)).toBe('45 minutes');
    expect(formatSpan(60_000)).toBe('1 minute');
    expect(formatSpan(30_000)).toBe('less than a minute');
    expect(formatSpan(-1)).toBe('not yet due');
  });

  it('says how many of the tasks are late', () => {
    const observations = observationsOf({ kind: 'operations' } as never, reportMetrics(AGGREGATE));

    expect(observations.join('\n')).toContain('2 tasks of the period are late.');
  });

  it('says the share of the answers that were repaired', () => {
    const repaired = reportMetrics({
      ...AGGREGATE,
      totals: { ...AGGREGATE.totals, succeeded: 7, repaired: 3, repairRate: 0.3 },
    });
    const observations = observationsOf({ kind: 'usage' } as never, repaired);

    expect(observations.join('\n')).toContain('30% of the answers were repaired by a second attempt.');
  });

  it('counts a share of nothing as nothing', () => {
    expect(share(0, 0)).toBe(0);
    expect(share(1, 4)).toBe(25);
  });

  it('writes a share as the report writes it', () => {
    expect(formatShare(25)).toBe('25%');
  });

  it('writes a duration as the report writes it', () => {
    expect(formatDuration(820)).toBe('820 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
  });
});
