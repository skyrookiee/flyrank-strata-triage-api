import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { writePdfDocument } from '../../src/capabilities/task-management/reporting/pdf-document';
import {
  planReport,
  tableCellX,
  tableRowBaseline,
} from '../../src/capabilities/task-management/reporting/report-layout';
import { aReport, entries } from '../support/report-fixture';
import { readPdfTextPositions } from '../support/pdf-document';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const reportingRoot = join(workspaceRoot, 'src', 'capabilities', 'task-management', 'reporting');

const THE_ROW_RULE = /truncateToWidth\(cell,/;

function reportingFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...reportingFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

describe('a table row is placed one way', () => {
  it('finds the file that writes the rule and the files that ask it', () => {
    const writes = 'const text = truncateToWidth(cell, width, table.size);\n';
    const asks = 'const cells = placedCells(table, row, 1);\n';

    expect(THE_ROW_RULE.test(writes)).toBe(true);
    expect(THE_ROW_RULE.test(asks)).toBe(false);
  });

  it('writes the rule once, in the file that holds the layout', () => {
    const files = reportingFiles(reportingRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const writers = files.filter((file) => THE_ROW_RULE.test(sources.get(file) ?? ''));

    expect(writers.map((file) => relative(workspaceRoot, file))).toEqual([
      relative(workspaceRoot, join(reportingRoot, 'report-layout.ts')),
    ]);
  });

  it('draws every table cell of every row where the layout says it goes', async () => {
    const report = aReport(entries(3));
    const plan = planReport(report);

    const own = readPdfTextPositions(writePdfDocument(plan))[0] ?? [];
    const real = readPdfTextPositions(await new PdfKitReportRenderer().render(report))[0] ?? [];
    const tables = plan.pages
      .flatMap((page) => page.blocks)
      .flatMap((block) => (block.kind === 'table' ? [block] : []));

    for (const entry of report.aggregate.entries) {
      const reference = entry.id.slice(0, 8);
      const table = tables.find((candidate) => candidate.rows.some((cells) => cells[0] === reference));

      if (table === undefined) {
        throw new Error('the layout holds no table that carries the entry');
      }

      const row = table.rows.findIndex((cells) => cells[0] === reference);

      for (const [column, cell] of (table.rows[row] ?? []).entries()) {
        const ownAt = own.findIndex((run) => run.text === reference) + column;
        const realAt = real.findIndex((run) => run.text === reference) + column;

        expect(own[ownAt]?.text).toBe(cell);
        expect(real[realAt]?.text).toBe(cell);
        expect(own[ownAt]?.x).toBeCloseTo(tableCellX(table, column), 0);
        expect(own[ownAt]?.y).toBeCloseTo(tableRowBaseline(table, row + 1), 0);
        expect(real[realAt]?.x).toBeCloseTo(tableCellX(table, column), 0);
        expect(real[realAt]?.y).toBeCloseTo(tableRowBaseline(table, row + 1), 0);
      }
    }
  });
});
