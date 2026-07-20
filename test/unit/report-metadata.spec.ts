import { DeterministicReportRenderer } from '../../src/capabilities/task-management/reporting/deterministic-report-renderer';
import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { aReport, entries } from '../support/report-fixture';

describe('the report document', () => {
  it('says what the document is about', () => {
    const metadata = planReport(aReport(entries(3))).metadata;

    expect(metadata.title).toContain('Strata activity report');
    expect(metadata.title).toContain('20 Sept 2026 to 20 Oct 2026');
    expect(metadata.author).toBe('demo@example.com');
    expect(metadata.subject).toContain('20 Sept 2026 to 20 Oct 2026');
    expect(metadata.creationDate.toISOString()).toBe('2026-10-20T12:00:00.000Z');
  });

  it('writes the metadata into the document the service writes', async () => {
    const bytes = await new PdfKitReportRenderer().render(aReport(entries(3)));
    const document = bytes.toString('latin1');

    expect(document).toContain('/Title');
    expect(document).toContain('/Author');
    expect(document).toContain('/Creator');
    expect(document).toContain('/CreationDate');
    expect(document).toContain(Buffer.from('Strata activity report', 'utf16le').toString('latin1'));
  });

  it('writes the metadata into the document the tests read', async () => {
    const bytes = await new DeterministicReportRenderer().render(aReport(entries(3)));
    const document = bytes.toString('latin1');

    expect(document).toContain('/Title (Strata activity report');
    expect(document).toContain('/Author (demo@example.com)');
    expect(document).toContain('/CreationDate (D:20261020120000Z)');
  });

  it('writes the same bytes for the same report', async () => {
    const first = await new DeterministicReportRenderer().render(aReport(entries(3)));
    const second = await new DeterministicReportRenderer().render(aReport(entries(3)));

    expect(first.equals(second)).toBe(true);
  });
});
