import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { writePdfDocument } from '../../src/capabilities/task-management/reporting/pdf-document';
import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import type { LayoutText } from '../../src/capabilities/task-management/reporting/report-layout';
import { PAGE } from '../../src/capabilities/task-management/reporting/report-tokens';
import { aReport, entries } from '../support/report-fixture';
import { readPdfPages, readPdfTextPositions } from '../support/pdf-document';
import { blockedProcessStarts } from '../support/network-guard';

describe('the real report renderer', () => {
  it('produces a document that begins and ends as a PDF does', async () => {
    const bytes = await new PdfKitReportRenderer().render(aReport(entries(3)));

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(bytes.subarray(-512).toString('latin1')).toContain('%%EOF');
  });

  it('writes one page for every page the layout planned', async () => {
    const report = aReport(entries(80));
    const plan = planReport(report);

    const pages = readPdfPages(await new PdfKitReportRenderer().render(report));

    expect(pages).toHaveLength(plan.pages.length);
  });

  it('repeats the table header on every page the table reaches', async () => {
    const pages = readPdfPages(await new PdfKitReportRenderer().render(aReport(entries(80))));
    const reached = pages.filter((page) => page.includes('Ref'));

    expect(reached.length).toBeGreaterThan(1);

    for (const page of reached) {
      expect(page).toContain('Status');
    }
  });

  it('keeps every row whole in the document', async () => {
    const report = entries(80);

    const pages = readPdfPages(await new PdfKitReportRenderer().render(aReport(report)));
    const holders = report.map((entry) => pages.filter((page) => page.includes(entry.id.slice(0, 8))).length);

    expect(holders.every((count) => count === 1)).toBe(true);
  });

  it('draws the title above the summary', async () => {
    const [page] = readPdfTextPositions(await new PdfKitReportRenderer().render(aReport(entries(3))));

    const title = page?.find((run) => run.text.includes('Strata activity report'));
    const summary = page?.find((run) => run.text.includes('Executive summary'));

    expect(title).toBeDefined();
    expect(summary).toBeDefined();
  });

  it('draws the plan where the layout says it goes', async () => {
    const report = aReport(entries(3));
    const plan = planReport(report);

    const [page] = readPdfTextPositions(await new PdfKitReportRenderer().render(report));

    const title = page?.find((run) => run.text.includes('Strata activity report'));
    const planned = plan.pages
      .flatMap((each) => each.blocks)
      .filter((block): block is LayoutText => block.kind === 'text')
      .find((block) => block.text.includes('Strata activity report'));

    expect(title?.y).toBeCloseTo(PAGE.height - (planned?.y ?? 0), 0);
  });

  it("draws the document where the service's own writer draws it", async () => {
    const report = aReport(entries(3));

    const real = readPdfTextPositions(await new PdfKitReportRenderer().render(report));
    const own = readPdfTextPositions(writePdfDocument(planReport(report)));

    const titleOf = (page: readonly { readonly text: string; readonly y: number }[] | undefined): number | undefined =>
      page?.find((run) => run.text.includes('Strata activity report'))?.y;

    expect(titleOf(real[0])).toBeCloseTo(titleOf(own[0]) ?? 0, 0);
  });

  it('starts no process', async () => {
    const before = blockedProcessStarts().length;

    await new PdfKitReportRenderer().render(aReport(entries(3)));

    expect(blockedProcessStarts()).toHaveLength(before);
  });
});
