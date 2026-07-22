import request from 'supertest';
import type { DataSource } from 'typeorm';
import { toReportData } from '../../src/capabilities/task-management/reporting/report-data';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { REPORT_RENDERER } from '../../src/capabilities/task-management/reporting/report-renderer';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { buildTestDataSource } from '../support/database';
import { readPdfPages } from '../support/pdf-document';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const REGISTER = '/api/v1/auth/register';
const LOGIN = '/api/v1/auth/login';
const TASKS = '/api/v1/tasks';
const USAGE = '/api/v1/ai/usage';

const ATTEMPTS = 80;

interface AccountBody {
  readonly id: string;
}

interface TokenBody {
  readonly accessToken: string;
}

interface TaskBody {
  readonly id: string;
}

interface TotalsBody {
  readonly totals: Record<string, number>;
}

const application = registerTaskApplication();

describe('the report document', () => {
  let dataSource: DataSource;
  let accountId: string;
  let credential: string;
  let taskId: string;

  beforeAll(async () => {
    const { app } = application();

    const registered = await request(app.getHttpServer())
      .post(REGISTER)
      .send({ email: 'reporter@example.com', password: PASSWORD });
    expect(registered.status).toBe(201);
    accountId = (registered.body as AccountBody).id;

    const loggedIn = await request(app.getHttpServer())
      .post(LOGIN)
      .send({ email: 'reporter@example.com', password: PASSWORD });
    expect(loggedIn.status).toBe(200);
    credential = `Bearer ${(loggedIn.body as TokenBody).accessToken}`;

    const created = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task to report on' });
    expect(created.status).toBe(201);
    taskId = (created.body as TaskBody).id;

    dataSource = buildTestDataSource();
    await dataSource.initialize();
    await recordAttempts();
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function recordAttempts(): Promise<void> {
    const recordedAt = new Date(Date.now() - 60_000);

    for (let index = 0; index < ATTEMPTS; index += 1) {
      await dataSource.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, input_tokens, output_tokens, duration_ms, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', $2, $3, $4, $5)`,
        [taskId, 100 + index, 20 + index, 120 + index, recordedAt.toISOString()],
      );
    }
  }

  it('writes a document of more than one page with the table header on every page', async () => {
    const { app } = application();
    const renderer = app.get<ReportRenderer>(REPORT_RENDERER);
    const reports = app.get(ReportAggregateRepository);

    const to = new Date(Date.now() + 60_000);
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const row = await reports.aggregate(accountId, from, to);
    const bytes = await renderer.render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: to.toISOString(),
        periodFrom: from.toISOString(),
        periodTo: to.toISOString(),
      }),
    );

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const pages = readPdfPages(bytes);

    expect(pages.length).toBeGreaterThan(1);

    const reached = pages.filter((page) => page.includes('Ref'));

    expect(reached.length).toBeGreaterThan(1);

    for (const page of reached) {
      expect(page).toContain('Status');
    }
  });

  it('writes the totals the usage endpoint answers with', async () => {
    const { app } = application();
    const renderer = app.get<ReportRenderer>(REPORT_RENDERER);
    const reports = app.get(ReportAggregateRepository);

    const to = new Date(Date.now() + 60_000);
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const row = await reports.aggregate(accountId, from, to);
    const bytes = await renderer.render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: to.toISOString(),
        periodFrom: from.toISOString(),
        periodTo: to.toISOString(),
      }),
    );

    const usage = await request(app.getHttpServer())
      .get(USAGE)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('authorization', credential);
    expect(usage.status).toBe(200);
    const totals = (usage.body as TotalsBody).totals;

    const summary = readPdfPages(bytes)[1] ?? '';

    expect(summary).toContain('ATTEMPTS');
    expect(summary).toContain(String(totals['attempts']));
  });

  it('keeps every row of the table whole', async () => {
    const { app } = application();
    const renderer = app.get<ReportRenderer>(REPORT_RENDERER);
    const reports = app.get(ReportAggregateRepository);

    const to = new Date(Date.now() + 60_000);
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const row = await reports.aggregate(accountId, from, to);
    const bytes = await renderer.render(
      toReportData({
        kind: 'usage',

        row,
        generatedAt: to.toISOString(),
        periodFrom: from.toISOString(),
        periodTo: to.toISOString(),
      }),
    );

    const pages = readPdfPages(bytes);
    const holders = row.entries.map((entry) => pages.filter((page) => page.includes(entry.id.slice(0, 8))).length);

    expect(holders).toHaveLength(ATTEMPTS);
    expect(holders.every((count) => count === 1)).toBe(true);
  });
});
