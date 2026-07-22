import type { DataSource } from 'typeorm';
import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { toReportData } from '../../src/capabilities/task-management/reporting/report-data';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { buildTestDataSource } from '../support/database';
import { readPdfPages } from '../support/pdf-document';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');

describe('the document the library writes', () => {
  let dataSource: DataSource;
  let reports: ReportAggregateRepository;
  let owner: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    reports = new ReportAggregateRepository(dataSource);

    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['report-real-renderer@example.com', 'hash'],
    );
    owner = (rows[0] as { id: string }).id;

    const tasks = await dataSource.query<{ id: string }[]>(
      'INSERT INTO tasks (owner_id, title, description) VALUES ($1, $2, $3) RETURNING id',
      [owner, 'A task', 'A body'],
    );

    for (let index = 0; index < 40; index += 1) {
      const failed = index % 11 === 0;

      await dataSource.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, failure_reason, model, prompt_version, input_tokens, output_tokens, duration_ms, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'a-model', 'a-version', $8, $9, $10, $11)`,
        [
          (tasks[0] as { id: string }).id,
          failed ? 'failed' : 'success',
          failed ? null : index % 3 === 0 ? 'feature' : 'bug',
          failed ? null : 'high',
          failed ? null : 0.9,
          failed ? null : 'because',
          failed ? 'the model gave no answer' : null,
          100 + index,
          20 + index,
          120 + index,
          new Date(Date.UTC(2026, 9, 10, 9, 0, 0) + index * 3600_000).toISOString(),
        ],
      );
    }
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('writes a document that opens and holds the report of the period', async () => {
    const row = await reports.aggregate(owner, FROM, TO);
    const bytes = await new PdfKitReportRenderer().render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: TO.toISOString(),
        periodFrom: FROM.toISOString(),
        periodTo: TO.toISOString(),
      }),
    );

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(bytes.subarray(-6).toString('latin1')).toContain('%%EOF');

    const pages = readPdfPages(bytes);

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]).toContain('Strata activity report');
    expect(pages[1]).toContain('Executive summary');
  });
});
