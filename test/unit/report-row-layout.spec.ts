import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { writePdfDocument } from '../../src/capabilities/task-management/reporting/pdf-document';
import { planReport, placedCells } from '../../src/capabilities/task-management/reporting/report-layout';
import type { PlacedCell } from '../../src/capabilities/task-management/reporting/report-layout';
import { PAGE } from '../../src/capabilities/task-management/reporting/report-tokens';
import { aReport, entries } from '../support/report-fixture';
import { readPdfTextPositions } from '../support/pdf-document';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const reportingRoot = join(workspaceRoot, 'src', 'capabilities', 'task-management', 'reporting');

const THE_CELL_RULE = /cellText\(/;
const THE_PLACEMENT_RULE = /placedCells\(/;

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
    const writes = 'const cells = columns.map((column) => cellText(row.cells[column], width, size));\n';
    const asks = 'const cells = placedCells(table, row);\n';

    expect(THE_CELL_RULE.test(writes)).toBe(true);
    expect(THE_PLACEMENT_RULE.test(asks)).toBe(true);
  });

  it('asks the layout where a cell goes instead of working it out', () => {
    const files = reportingFiles(reportingRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const renderers = ['pdf-document.ts', 'pdfkit-report-renderer.ts'];

    for (const renderer of renderers) {
      const source = sources.get(join(reportingRoot, renderer)) ?? '';

      expect(source).toContain('placedCells(');
      expect(source).not.toContain('cellText(');
    }
  });

  it('writes the rule once, in the file that holds the layout', () => {
    const files = reportingFiles(reportingRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const writers = files.filter((file) => THE_CELL_RULE.test(sources.get(file) ?? ''));

    expect(writers.map((file) => relative(workspaceRoot, file))).toEqual([
      relative(workspaceRoot, join(reportingRoot, 'report-layout.ts')),
    ]);
  });

  it('draws every table cell of every row where the layout says it goes', async () => {
    const report = aReport(entries(3));
    const plan = planReport(report);

    const own = readPdfTextPositions(writePdfDocument(plan));
    const real = readPdfTextPositions(await new PdfKitReportRenderer().render(report));
    const ownRuns = own.flatMap((page) => page);
    const realRuns = real.flatMap((page) => page);
    const tables = plan.pages
      .flatMap((page) => page.blocks)
      .flatMap((block) => (block.kind === 'table' ? [block] : []));

    for (const entry of report.aggregate.entries) {
      const reference = entry.id.slice(0, 8);
      const table = tables.find((candidate) => candidate.rows.some((row) => row.cells[0] === reference));

      if (table === undefined) {
        throw new Error('the layout holds no table that carries the entry');
      }

      const row = table.rows.findIndex((candidate) => candidate.cells[0] === reference);

      for (const cell of placedCells(table, row + 1)) {
        const ownAt = ownRuns.findIndex((run) => isTheSame(run, cell));
        const realAt = realRuns.findIndex((run) => isTheSame(run, cell));

        expect(ownRuns[ownAt]).toBeDefined();
        expect(realRuns[realAt]).toBeDefined();
        expect(ownRuns[ownAt]?.x).toBeCloseTo(cell.x, 0);
        expect(ownRuns[ownAt]?.y).toBeCloseTo(PAGE.height - cell.baseline, 0);
        expect(realRuns[ownAt]?.x).toBeCloseTo(cell.x, 0);
        expect(realRuns[realAt]?.y).toBeCloseTo(PAGE.height - cell.baseline, 0);
      }
    }
  });
});

function isTheSame(run: { readonly text: string; readonly x: number; readonly y: number }, cell: PlacedCell): boolean {
  return (
    run.text === cell.text && Math.abs(run.x - cell.x) < 0.5 && Math.abs(run.y - (PAGE.height - cell.baseline)) < 0.5
  );
}
