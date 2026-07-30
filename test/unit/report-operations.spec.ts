import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import type { LayoutPage } from '../../src/capabilities/task-management/reporting/report-layout';
import type { ReportData } from '../../src/capabilities/task-management/reporting/report-data';

const AGGREGATE = {
  totals: {
    attempts: 4,
    succeeded: 3,
    repaired: 0,
    failed: 1,
    inputTokens: 400,
    outputTokens: 100,
    avgDurationMs: 1500,
    p95DurationMs: 2400,
    repairRate: 0,
    inputTokensPerThousand: 100,
    outputTokensPerThousand: 25,
    totalTokensPerThousand: 125,
  },
  previous: {
    attempts: 4,
    succeeded: 3,
    repaired: 0,
    failed: 1,
    inputTokens: 400,
    outputTokens: 100,
    avgDurationMs: 1500,
    p95DurationMs: 2400,
    repairRate: 0,
    inputTokensPerThousand: 100,
    outputTokensPerThousand: 25,
    totalTokensPerThousand: 125,
  },
  breakdown: [{ day: '2026-10-20', attempts: 4, answered: 3, inputTokens: 400, outputTokens: 100 }],
  topCategories: [{ category: 'bug', attempts: 4, inputTokens: 400, outputTokens: 100 }],
  entries: [],
  tasks: {
    tasks: 6,
    open: 2,
    inProgress: 1,
    inHand: 0,
    finished: 0,
    done: 3,
    highPriority: 2,
    classified: 5,
    withADueDate: 0,
    overdue: 0,
    archived: 0,
  },
  runs: {
    runs: 4,
    completed: 2,
    failed: 1,
    running: 1,
    averageDurationMs: 1200,
    p95DurationMs: 3000,
  },
  failingNodes: [{ nodeId: 'a-node', failures: 3 }],
  lateTasks: [],
  taskDays: [],
};

function aReport(kind: 'usage' | 'operations' | 'combined', aggregate = AGGREGATE): ReportData {
  return {
    kind,
    generatedAt: new Date('2026-10-20T12:00:00.000Z'),
    periodFrom: new Date('2026-09-20T12:00:00.000Z'),
    periodTo: new Date('2026-10-21T00:00:00.000Z'),
    reportId: '11111111-1111-4111-8111-111111111111',
    owner: 'demo@example.com',
    aggregate,
  };
}

function textOf(plan: { readonly pages: readonly LayoutPage[] }): string {
  return plan.pages
    .flatMap((page) => page.blocks)
    .flatMap((block) => {
      if (block.kind === 'text') {
        return [block.text];
      }

      if (block.kind === 'table') {
        return block.rows.flatMap((row) => row.cells);
      }

      return [];
    })
    .join('\n');
}

describe('the report of the work of the account', () => {
  it('holds the tasks that are late and the tasks that are put away', () => {
    const text = textOf(planReport(aReport('operations')));

    expect(text).toContain('Late');
    expect(text).toContain('Put away');
    expect(text).toContain('With a date they are due');
  });

  it('holds the tasks and the runs of the period', () => {
    const text = textOf(planReport(aReport('operations')));

    expect(text).toContain('Tasks');
    expect(text).toContain('Workflow runs');
    expect(text).toContain('Tasks made');
    expect(text).toContain('Runs made');
    expect(text).toContain('The nodes that failed the most');
    expect(text).toContain('a-node');
  });

  it('holds no table of the model', () => {
    const text = textOf(planReport(aReport('operations')));

    expect(text).not.toContain('Activity per day');
    expect(text).not.toContain('Most used categories');
  });

  it('holds both when the caller asks for both', () => {
    const text = textOf(planReport(aReport('combined')));

    expect(text).toContain('Activity per day');
    expect(text).toContain('Tasks');
  });

  it('says when there was no task and no run', () => {
    const empty = {
      ...AGGREGATE,
      tasks: {
        tasks: 0,
        open: 0,
        inProgress: 0,
        inHand: 0,
        finished: 0,
        done: 0,
        highPriority: 0,
        classified: 0,
        withADueDate: 0,
        overdue: 0,
        archived: 0,
      },
      runs: { runs: 0, completed: 0, failed: 0, running: 0, averageDurationMs: 0, p95DurationMs: 0 },
      failingNodes: [],
      lateTasks: [],
      taskDays: [],
    };
    const text = textOf(planReport(aReport('operations', empty)));

    expect(text).toContain('No task was made in this period.');
    expect(text).toContain('No workflow was run in this period.');
  });

  it('names the report after the kind it is about', () => {
    expect(textOf(planReport(aReport('operations')))).toContain('Strata operations report');
    expect(textOf(planReport(aReport('combined')))).toContain('Strata activity and operations report');
    expect(textOf(planReport(aReport('usage')))).toContain('Strata activity report');
  });
});
