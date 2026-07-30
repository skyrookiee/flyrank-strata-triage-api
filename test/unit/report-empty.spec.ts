import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import type {
  LayoutPage,
  LayoutTable,
  LayoutText,
} from '../../src/capabilities/task-management/reporting/report-layout';
import type { ReportData } from '../../src/capabilities/task-management/reporting/report-data';

const EMPTY: ReportData = {
  kind: 'usage',
  generatedAt: new Date('2026-10-20T12:00:00.000Z'),
  periodFrom: new Date('2026-09-20T12:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  reportId: '11111111-1111-4111-8111-111111111111',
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
    breakdown: [],
    topCategories: [],
    entries: [],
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
  },
};

function textsOf(page: LayoutPage): readonly string[] {
  return page.blocks.filter((block): block is LayoutText => block.kind === 'text').map((block) => block.text);
}

function tablesOf(page: LayoutPage): readonly LayoutTable[] {
  return page.blocks.filter((block): block is LayoutTable => block.kind === 'table');
}

describe('a report of a period with nothing in it', () => {
  const plan = planReport(EMPTY);
  const text = plan.pages.flatMap((page) => textsOf(page)).join('\n');

  it('says that no activity was recorded', () => {
    expect(text).toContain('No activity was recorded in this period.');
    expect(text).toContain('No classification was made in this period.');
    expect(text).toContain('No attempts were recorded in this period.');
  });

  it('holds no table of nothing', () => {
    expect(tablesOf(plan.pages[0] ?? { blocks: [] })).toEqual([]);
  });

  it('says what the period held', () => {
    expect(text).toContain('This report covers');
    expect(text).toContain('0 classification attempts');
  });

  it('still names every page of the report', () => {
    for (const [index, page] of plan.pages.entries()) {
      expect(textsOf(page).join('\n')).toContain(`Page ${index + 1} of ${plan.pages.length}`);
    }
  });
});
