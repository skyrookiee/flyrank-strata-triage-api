import type { ReportData, ReportEntry } from '../../src/capabilities/task-management/reporting/report-data';

export function anEntry(index: number): ReportEntry {
  return {
    id: `${String(index).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}`,
    status: 'success',
    category: 'bug',
    model: 'a-model',
    createdAt: new Date(Date.UTC(2026, 9, 20, 9, 0, 0) + index * 60_000),
    inputTokens: 100 + index,
    outputTokens: 20,
    durationMs: 120,
  };
}

export function entries(count: number): readonly ReportEntry[] {
  return Array.from({ length: count }, (_unused, index) => anEntry(index));
}

export function aReport(reportEntries: readonly ReportEntry[], kind: ReportData['kind'] = 'usage'): ReportData {
  return {
    kind,
    generatedAt: new Date('2026-10-20T12:00:00.000Z'),
    periodFrom: new Date('2026-09-20T12:00:00.000Z'),
    periodTo: new Date('2026-10-20T12:00:00.000Z'),
    reportId: '11111111-1111-4111-8111-111111111111',
    owner: 'demo@example.com',
    aggregate: {
      totals: {
        attempts: reportEntries.length,
        succeeded: reportEntries.length,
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
        attempts: reportEntries.length,
        succeeded: reportEntries.length,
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
      breakdown: [
        {
          day: '2026-10-20',
          attempts: reportEntries.length,
          answered: reportEntries.length,
          inputTokens: 0,
          outputTokens: 0,
        },
      ],
      tasks: {
        tasks: reportEntries.length,
        open: reportEntries.length,
        inProgress: 0,
        inHand: 0,
        finished: 0,
        done: 0,
        highPriority: 0,
        classified: reportEntries.length,
        withADueDate: 0,
        overdue: 0,
        archived: 0,
      },
      runs: {
        runs: 0,
        completed: 0,
        failed: 0,
        running: 0,
        averageDurationMs: 0,
        p95DurationMs: 0,
      },
      failingNodes: [],
      lateTasks: [],
      taskDays: [],
      topCategories: [{ category: 'bug', attempts: reportEntries.length, inputTokens: 0, outputTokens: 0 }],
      entries: reportEntries,
    },
  };
}
