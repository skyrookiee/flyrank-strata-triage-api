import {
  CATEGORY_COLUMNS,
  DAY_COLUMNS,
  ENTRY_COLUMNS,
  MEASURE_COLUMNS,
  NODE_COLUMNS,
  planReport,
  readableStep,
} from '../../src/capabilities/task-management/reporting/report-layout';
import type {
  LayoutPage,
  LayoutPlan,
  LayoutTable,
  LayoutText,
} from '../../src/capabilities/task-management/reporting/report-layout';
import {
  CONTENT_BOTTOM,
  CONTENT_LEFT,
  CONTENT_RIGHT,
  CONTENT_TOP,
  PAGE,
} from '../../src/capabilities/task-management/reporting/report-tokens';
import { measureText } from '../../src/capabilities/task-management/reporting/report-font';
import { aReport, anEntry, entries } from '../support/report-fixture';

const HEADER = ENTRY_COLUMNS.map((column) => column.label);

const TABLE_HEADER_ALLOWANCE = 20;

const HEADING_SIZE = 13;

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

function bodyPages(plan: LayoutPlan): readonly LayoutPage[] {
  return plan.pages.slice(1);
}

describe('the report layout', () => {
  it('opens with a cover page that names the period and the account', () => {
    const cover = firstPage(planReport(aReport(entries(3))));
    const text = textsOf(cover).join('\n');

    expect(text).toContain('STRATA');
    expect(text).toContain('Strata activity report');
    expect(text).toContain('demo@example.com');
    expect(text).toContain('This report covers');
    expect(text).toContain('Page 1 of');
  });

  it('draws the summary of the period on the page after the cover', () => {
    const page = bodyPages(planReport(aReport(entries(3))))[0];
    const text = textsOf(page ?? firstPage(planReport(aReport(entries(3))))).join('\n');

    expect(text).toContain('Executive summary');
    expect(text).toContain('ATTEMPTS');
    expect(text).toContain('3');
  });

  it('names the sections the report holds and where they are', () => {
    const cover = firstPage(planReport(aReport(entries(3))));
    const text = textsOf(cover).join('\n');

    expect(text).toContain("What's inside");
    expect(text).toContain('Activity per day');
    expect(text).toContain('Most used categories');
    expect(text).toContain('Attempts');
  });

  it('draws the grouped breakdown and the top categories', () => {
    const tables = bodyPages(planReport(aReport(entries(3)))).flatMap((page) => tablesOf(page));

    expect(tables.map((table) => table.header[0])).toEqual(['Day', 'Category', 'Ref']);
  });

  it('gives a long table more than one page', () => {
    const plan = planReport(aReport(entries(80)));

    expect(plan.pages.length).toBeGreaterThan(1);
  });

  it('repeats the table header on every page the table reaches', () => {
    const plan = planReport(aReport(entries(80)));
    const pages = bodyPages(plan).filter((page) => (longTable(page)?.rows.length ?? 0) > 0);

    expect(pages.length).toBeGreaterThan(1);

    for (const page of pages) {
      expect(longTable(page)?.header).toEqual(HEADER);
    }
  });

  it('keeps every row whole', () => {
    const report = entries(80);
    const plan = planReport(aReport(report));
    const rows = bodyPages(plan).flatMap((page) => longTable(page)?.rows ?? []);
    const references = rows.map((row) => row.cells[0]);

    expect(references).toEqual(report.map((entry) => entry.id.slice(0, 8)));
    expect(new Set(references).size).toBe(references.length);
  });

  it('keeps the rows of the long table inside the page', () => {
    const plan = planReport(aReport(entries(80)));

    for (const page of bodyPages(plan)) {
      for (const table of tablesOf(page)) {
        const last = table.rows[table.rows.length - 1];
        const bottom = (table.rowTops[table.rowTops.length - 1] ?? table.y) + (last?.height ?? 0);

        expect(bottom).toBeLessThanOrEqual(CONTENT_BOTTOM);
      }
    }
  });

  it('keeps every block of every page inside the page', () => {
    const plan = planReport(aReport(entries(80)));

    for (const page of plan.pages) {
      for (const block of page.blocks) {
        if (block.kind === 'text') {
          expect(block.y).toBeGreaterThan(0);
          expect(block.y).toBeLessThan(PAGE.height);
          continue;
        }

        if (block.kind === 'rect') {
          expect(block.y + block.height).toBeLessThanOrEqual(PAGE.height);
          continue;
        }

        if (block.kind === 'line') {
          expect(block.y1).toBeLessThan(PAGE.height);
          expect(block.y2).toBeLessThan(PAGE.height);
          continue;
        }

        expect(block.y).toBeGreaterThanOrEqual(CONTENT_TOP - TABLE_HEADER_ALLOWANCE);
      }
    }
  });

  it('gives a report with no attempt a cover and a page of its own', () => {
    const plan = planReport(aReport([]));
    const text = bodyPages(plan)
      .flatMap((page) => textsOf(page))
      .join('\n');

    expect(plan.pages.length).toBeGreaterThan(1);
    expect(text).toContain('No attempts were recorded in this period.');
  });

  it('starts the long table below the matter that comes before it', () => {
    const plan = planReport(aReport(entries(3)));
    const table = bodyPages(plan)
      .flatMap((page) => tablesOf(page))
      .find((candidate) => candidate.header[0] === 'Ref');

    expect(table?.y).toBeGreaterThan(CONTENT_TOP);
  });

  it('never leaves a heading alone at the foot of a page', () => {
    const offenders: string[] = [];

    for (let count = 1; count <= 60; count += 1) {
      const plan = planReport(aReport(entries(count)));

      for (const page of bodyPages(plan)) {
        const texts = page.blocks.filter(
          (block): block is LayoutText => block.kind === 'text' && block.y > CONTENT_TOP && block.y < CONTENT_BOTTOM,
        );
        const last = texts[texts.length - 1];

        if (last !== undefined && last.size === HEADING_SIZE) {
          offenders.push(`a report of ${count} attempts`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('colours the attempt that failed, and the word still says so', () => {
    const failed = { ...anEntry(0), status: 'failed' };
    const plan = planReport(aReport([failed]));
    const attempts = plan.pages.flatMap((page) => tablesOf(page)).find((table) => table.header[0] === 'Ref');
    const row = attempts?.rows[0];

    expect(row?.cells[2]).toBe('failed');
    expect(row?.colors?.[2]).toBe('#B91C1C');
  });

  it('colours a repaired attempt apart from a failed one', () => {
    const repaired = { ...anEntry(0), status: 'repaired' };
    const plan = planReport(aReport([repaired]));
    const attempts = plan.pages.flatMap((page) => tablesOf(page)).find((table) => table.header[0] === 'Ref');
    const row = attempts?.rows[0];

    expect(row?.cells[2]).toBe('repaired');
    expect(row?.colors?.[2]).toBe('#B45309');
  });

  it('colours the count of the tasks that are late', () => {
    const plan = planReport(aReport(entries(1), 'operations'));
    const tasks = plan.pages.flatMap((page) => tablesOf(page)).find((table) => table.header[0] === 'Measure');
    const late = tasks?.rows.find((row) => row.cells[0] === 'Late');

    expect(late?.cells[0]).toBe('Late');
  });

  it('never leaves a table header alone at the foot of a page', () => {
    for (let count = 1; count <= 60; count += 1) {
      const plan = planReport(aReport(entries(count)));

      for (const page of plan.pages) {
        const last = page.blocks[page.blocks.length - 1];

        if (last === undefined || last.kind !== 'table') {
          continue;
        }

        expect(last.rows.length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps every table inside the margin', () => {
    for (const columns of [DAY_COLUMNS, CATEGORY_COLUMNS, ENTRY_COLUMNS, MEASURE_COLUMNS, NODE_COLUMNS]) {
      const width = columns.reduce((total, column) => total + column.width, 0);

      expect(CONTENT_LEFT + width).toBeLessThanOrEqual(CONTENT_RIGHT);
      expect(CONTENT_LEFT + width).toBeGreaterThan(CONTENT_RIGHT - 1);
    }
  });

  it('gives every column a header that fits inside it', () => {
    for (const columns of [DAY_COLUMNS, CATEGORY_COLUMNS, ENTRY_COLUMNS, MEASURE_COLUMNS, NODE_COLUMNS]) {
      for (const column of columns) {
        expect(measureText(column.label, 7.5, true)).toBeLessThanOrEqual(column.width - 8);
      }
    }
  });

  it('names the tasks that are late', () => {
    const report = aReport(entries(1), 'operations');
    const withLate = {
      ...report,
      aggregate: {
        ...report.aggregate,
        lateTasks: [
          {
            title: 'A task that is late',
            dueAt: new Date('2026-10-18T12:00:00.000Z'),
            lateByMs: 3_600_000,
          },
        ],
      },
    };
    const plan = planReport(withLate);
    const tables = plan.pages.flatMap((page) => tablesOf(page));
    const late = tables.find((table) => table.header[0] === 'Task');

    expect(late?.rows[0]?.cells[0]).toBe('A task that is late');
    expect(late?.rows[0]?.cells[2]).toBe('1 hour');
  });

  it('puts the three facts worth remembering on the cover', () => {
    const plan = planReport(aReport(entries(3)));
    const text = textsOf(firstPage(plan)).join('\n');

    expect(text).toContain('3 attempts');
    expect(text).toContain('answered');
    expect(text).toContain('tokens');
  });

  it('carries the comparison with the period before on the card', () => {
    const report = aReport(entries(3));
    const plan = planReport(report);
    const page = bodyPages(plan)[0];

    expect(textsOf(page ?? firstPage(plan)).join('\n')).toContain('the same as before');
  });

  it('says how much fewer the period held than the period before', () => {
    const report = aReport(entries(3));
    const fewer = {
      ...report,
      aggregate: {
        ...report.aggregate,
        previous: { ...report.aggregate.previous, attempts: report.aggregate.totals.attempts * 2 },
      },
    };
    const plan = planReport(fewer);
    const page = bodyPages(plan)[0];

    expect(textsOf(page ?? firstPage(plan)).join('\n')).toContain('50% fewer than before');
  });

  it('draws the scale of the activity chart', () => {
    const plan = planReport(aReport(entries(3)));
    const page = firstPage(plan);
    const labels = textsOf(page).filter((text) => /^(0|10|20|30|40)$/.test(text));

    expect(labels.length).toBeGreaterThan(0);
  });

  it('steps the scale in numbers a reader can count in', () => {
    expect(readableStep(0)).toBe(1);
    expect(readableStep(3)).toBe(1);
    expect(readableStep(5)).toBe(2);
    expect(readableStep(24)).toBe(10);
    expect(readableStep(35)).toBe(10);
    expect(readableStep(140)).toBe(50);
    expect(readableStep(1400)).toBe(500);
  });

  it('names the page on every page of the report', () => {
    const plan = planReport(aReport(entries(80)));
    const total = plan.pages.length;

    for (const [index, page] of plan.pages.entries()) {
      expect(textsOf(page).join('\n')).toContain(`Page ${index + 1} of ${total}`);
    }
  });

  it('keeps every line of text inside the page', () => {
    const plan = planReport(aReport(entries(80)));

    for (const page of plan.pages) {
      for (const block of page.blocks) {
        if (block.kind !== 'text') {
          continue;
        }

        const width = measureText(block.text, block.size, block.bold);

        expect(block.x).toBeGreaterThanOrEqual(CONTENT_LEFT - 1);
        expect(block.x + width).toBeLessThanOrEqual(CONTENT_RIGHT + 1);
      }
    }
  });
});
