import { ENTRY_COLUMNS, PAGE, planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import type {
  LayoutPage,
  LayoutPlan,
  LayoutTable,
  LayoutText,
} from '../../src/capabilities/task-management/reporting/report-layout';
import { aReport, entries } from '../support/report-fixture';

const HEADER = ENTRY_COLUMNS.map((column) => column.label);

function textsOf(page: LayoutPage): readonly string[] {
  return page.blocks.filter((block): block is LayoutText => block.kind === 'text').map((block) => block.text);
}

function tablesOf(page: LayoutPage): readonly LayoutTable[] {
  return page.blocks.filter((block): block is LayoutTable => block.kind === 'table');
}

function longTable(page: LayoutPage): LayoutTable | undefined {
  return tablesOf(page).find((table) => table.header[0] === 'Ref');
}

function firstPage(plan: LayoutPlan): LayoutPage {
  const page = plan.pages[0];

  if (page === undefined) {
    throw new Error('the plan has no page');
  }

  return page;
}

describe('the report layout', () => {
  it('draws the totals on the first page', () => {
    const plan = planReport(aReport(entries(3)));
    const text = textsOf(firstPage(plan)).join('\n');

    expect(text).toContain('Attempts 3');
    expect(text).toContain('Succeeded 3');
  });

  it('draws the grouped breakdown and the top categories on the first page', () => {
    const tables = tablesOf(firstPage(planReport(aReport(entries(3)))));

    expect(tables.map((table) => table.header[0])).toEqual(['Day', 'Category', 'Ref']);
  });

  it('gives a long table more than one page', () => {
    const plan = planReport(aReport(entries(80)));

    expect(plan.pages.length).toBeGreaterThan(1);
  });

  it('repeats the table header on every page the table reaches', () => {
    const plan = planReport(aReport(entries(80)));
    const pages = plan.pages.filter((page) => (longTable(page)?.rows.length ?? 0) > 0);

    expect(pages.length).toBeGreaterThan(1);

    for (const page of pages) {
      expect(longTable(page)?.header).toEqual(HEADER);
    }
  });

  it('keeps every row whole', () => {
    const report = entries(80);
    const plan = planReport(aReport(report));
    const rows = plan.pages.flatMap((page) => longTable(page)?.rows ?? []);
    const references = rows.map((row) => row[0]);

    expect(references).toEqual(report.map((entry) => entry.id.slice(0, 8)));
    expect(new Set(references).size).toBe(references.length);
  });

  it('keeps the rows of the long table inside the page', () => {
    const plan = planReport(aReport(entries(80)));

    for (const page of plan.pages) {
      for (const table of tablesOf(page)) {
        const last = table.y - (table.rows.length + 1) * table.rowHeight;

        expect(last).toBeGreaterThanOrEqual(PAGE.marginBottom);
      }
    }
  });

  it('draws one page for a report with no attempt', () => {
    const plan = planReport(aReport([]));

    expect(plan.pages).toHaveLength(1);
    expect(longTable(firstPage(plan))?.rows).toEqual([]);
  });

  it('starts the long table below the matter that comes before it', () => {
    const plan = planReport(aReport(entries(3)));
    const page = firstPage(plan);
    const table = longTable(page);

    expect(table).toBeDefined();
    expect(table?.y).toBeLessThan(PAGE.height - PAGE.marginTop);
  });
});
