import { DeterministicReportRenderer } from '../../src/capabilities/task-management/reporting/deterministic-report-renderer';
import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import { aReport, entries } from '../support/report-fixture';
import { readPdfPages } from '../support/pdf-document';
import { blockedProcessStarts } from '../support/network-guard';

describe('the deterministic report renderer', () => {
  it('produces a document that begins and ends as a PDF does', async () => {
    const bytes = await new DeterministicReportRenderer().render(aReport(entries(3)));

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(bytes.subarray(-6).toString('latin1')).toContain('%%EOF');
  });

  it('writes one page for every page the layout planned', async () => {
    const report = aReport(entries(80));
    const plan = planReport(report);

    const pages = readPdfPages(await new DeterministicReportRenderer().render(report));

    expect(pages).toHaveLength(plan.pages.length);
  });

  it('writes the report title and the account on the cover', async () => {
    const pages = readPdfPages(await new DeterministicReportRenderer().render(aReport(entries(3))));

    expect(pages[0]).toContain('Strata activity report');
    expect(pages[0]).toContain('demo@example.com');
  });

  it('writes the summary of the period after the cover', async () => {
    const pages = readPdfPages(await new DeterministicReportRenderer().render(aReport(entries(3))));

    expect(pages[1]).toContain('Executive summary');
    expect(pages[1]).toContain('ATTEMPTS');
  });

  it('names the page on every page', async () => {
    const report = aReport(entries(80));
    const plan = planReport(report);
    const pages = readPdfPages(await new DeterministicReportRenderer().render(report));

    for (const [index, page] of pages.entries()) {
      expect(page).toContain(`Page ${index + 1} of ${plan.pages.length}`);
    }
  });

  it('repeats the table header on every page the table reaches', async () => {
    const pages = readPdfPages(await new DeterministicReportRenderer().render(aReport(entries(80))));
    const reached = pages.filter((page) => page.includes('Ref'));

    expect(reached.length).toBeGreaterThan(1);

    for (const page of reached) {
      expect(page).toContain('Status');
    }
  });

  it('keeps every row whole in the document', async () => {
    const report = entries(80);

    const pages = readPdfPages(await new DeterministicReportRenderer().render(aReport(report)));
    const holders = report.map((entry) => pages.filter((page) => page.includes(entry.id.slice(0, 8))).length);

    expect(holders.every((count) => count === 1)).toBe(true);
  });

  it('starts no process', async () => {
    const before = blockedProcessStarts().length;

    await new DeterministicReportRenderer().render(aReport(entries(3)));

    expect(blockedProcessStarts()).toHaveLength(before);
  });
});
