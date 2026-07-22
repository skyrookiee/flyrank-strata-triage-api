import type { DataSource } from 'typeorm';
import { AttemptStore } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import { UsageHandler } from '../../src/capabilities/ai-triage/usage/usage.handler';
import { UsageQuery } from '../../src/capabilities/ai-triage/usage/usage.query';
import { DeterministicReportRenderer } from '../../src/capabilities/task-management/reporting/deterministic-report-renderer';
import { toReportData } from '../../src/capabilities/task-management/reporting/report-data';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildTestDataSource } from '../support/database';
import { readPdfPages } from '../support/pdf-document';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');
const ATTEMPTS = 80;

describe('the report document', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let usage: UsageHandler;
  let reports: ReportAggregateRepository;
  let owner: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
    usage = new UsageHandler(new AttemptStore(dataSource));
    reports = new ReportAggregateRepository(dataSource);

    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['report-document@example.com', 'hash'],
    );
    owner = (rows[0] as { id: string }).id;

    const task = await tasks.insert({ ownerId: owner, title: 'A task', description: 'A body', now: new Date() });

    for (let index = 0; index < ATTEMPTS; index += 1) {
      await dataSource.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, input_tokens, output_tokens, duration_ms, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', $2, $3, $4, $5)`,
        [task.id, 100 + index, 20 + index, 120 + index, '2026-10-10T10:00:00.000Z'],
      );
    }
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function theDocument(): Promise<{ readonly bytes: Buffer; readonly pages: readonly string[] }> {
    const row = await reports.aggregate(owner, FROM, TO);
    const bytes = await new DeterministicReportRenderer().render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: TO.toISOString(),
        periodFrom: FROM.toISOString(),
        periodTo: TO.toISOString(),
      }),
    );

    return { bytes, pages: readPdfPages(bytes) };
  }

  it('writes a document that opens as a PDF', async () => {
    const { bytes } = await theDocument();

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(bytes.subarray(-6).toString('latin1')).toContain('%%EOF');
  });

  it('writes a document of more than one page', async () => {
    const { pages } = await theDocument();

    expect(pages.length).toBeGreaterThan(1);
  });

  it('repeats the table header on every page the table reaches', async () => {
    const { pages } = await theDocument();
    const reached = pages.filter((page) => page.includes('Ref'));

    expect(reached.length).toBeGreaterThan(1);

    for (const page of reached) {
      expect(page).toContain('Category');
    }
  });

  it('keeps every row of the table whole', async () => {
    const aggregate = await reports.aggregate(owner, FROM, TO);
    const { pages } = await theDocument();

    const holders = aggregate.entries.map(
      (entry) => pages.filter((page) => page.includes(entry.id.slice(0, 8))).length,
    );

    expect(holders).toHaveLength(ATTEMPTS);
    expect(holders.every((count) => count === 1)).toBe(true);
  });

  it('writes the totals the account\u2019s own usage aggregate counts', async () => {
    const totals = await usage.execute(new UsageQuery(owner, { from: FROM, to: TO }));
    const { pages } = await theDocument();

    expect(pages[1]).toContain('ATTEMPTS');
    expect(pages[1]).toContain(String(totals.totals.attempts));
  });

  it('carries a breakdown of more days than a page holds onto the next page', async () => {
    const other = await anAccount('report-days@example.com');
    const task = await tasks.insert({ ownerId: other, title: 'A task', description: 'A body', now: new Date() });
    const from = new Date('2026-09-01T00:00:00.000Z');
    const to = new Date('2026-12-01T00:00:00.000Z');

    for (let day = 0; day < 60; day += 1) {
      const recordedAt = new Date(Date.UTC(2026, 8, 5, 12, 0, 0) + day * 24 * 60 * 60 * 1000);

      await dataSource.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', $2)`,
        [task.id, recordedAt.toISOString()],
      );
    }

    const row = await reports.aggregate(other, from, to);
    const bytes = await new DeterministicReportRenderer().render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: to.toISOString(),
        periodFrom: from.toISOString(),
        periodTo: to.toISOString(),
      }),
    );
    const pages = readPdfPages(bytes);

    expect(row.breakdown.length).toBeGreaterThan(40);
    expect(pages.length).toBeGreaterThan(1);

    for (const day of row.breakdown) {
      expect(pages.join('\n')).toContain(day.day);
    }
  });

  it('keeps a long model name inside its column', async () => {
    const other = await anAccount('report-model@example.com');
    const task = await tasks.insert({ ownerId: other, title: 'A task', description: 'A body', now: new Date() });

    await dataSource.query(
      `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-very-long-model-name-that-does-not-fit', 'a-version', $2)`,
      [task.id, '2026-10-10T10:00:00.000Z'],
    );

    const row = await reports.aggregate(other, FROM, TO);
    const bytes = await new DeterministicReportRenderer().render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: TO.toISOString(),
        periodFrom: FROM.toISOString(),
        periodTo: TO.toISOString(),
      }),
    );
    const page = readPdfPages(bytes)[1] ?? '';

    expect(page).toContain('a-very-long-model-name-');
    expect(page).toContain('that-does-not-fit');
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return (rows[0] as { id: string }).id;
  }
});
