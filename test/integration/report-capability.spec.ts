import type { DataSource } from 'typeorm';
import { GenerateReportHandler } from '../../src/capabilities/task-management/commands/generate-report.handler';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { GenerateReportCommand } from '../../src/capabilities/task-management/commands/generate-report.command';
import { ReadReportFileHandler } from '../../src/capabilities/task-management/queries/read-report-file.handler';
import { ReadReportFileQuery } from '../../src/capabilities/task-management/queries/read-report-file.query';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import { ReportMaker } from '../../src/capabilities/task-management/reporting/report-maker';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { ReportNotFoundError } from '../../src/capabilities/service-runtime/errors/service-error';
import { buildTestDataSource } from '../support/database';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

describe('the report capability', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let reports: ReportRepository;
  let files: ReportFileStore;
  let generate: GenerateReportHandler;
  let read: ReadReportFileHandler;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
    reports = new ReportRepository(dataSource);
    files = new ReportFileStore(loadConfiguration());
    generate = new GenerateReportHandler(
      new ReportMaker(
        new ReportAggregateRepository(dataSource),
        files,
        reports,
        {
          render: () => Promise.resolve(Buffer.from('%PDF-1.4 the report')),
        },
        loadConfiguration(),
        new MetricsService(),
      ),
      new JobRepository(dataSource),
      loadConfiguration(),
    );
    read = new ReadReportFileHandler(reports, files);

    owner = await anAccount('report-capability@example.com');
    other = await anAccount('report-capability-other@example.com');

    const task = await tasks.insert({ ownerId: owner, title: 'A task', description: 'A body', now: new Date() });

    await dataSource.query(
      `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', now())`,
      [task.id],
    );
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return (rows[0] as { id: string }).id;
  }

  it('makes the report of the account and writes its document', async () => {
    const result = await generate.execute(new GenerateReportCommand(owner, false));

    expect(result.created).toBe(true);
    expect(result.report.kind).toBe('usage');
    expect(result.report.state).toBe('ready');
    expect(result.report.byteSize).toBeGreaterThan(0);
    expect(result.report.ownerId).toBe(owner);
  });

  it('admits a report that the worker draws, and gives the work to the worker', async () => {
    const fresh = await anAccount('report-admitted@example.com');

    const result = await generate.execute(new GenerateReportCommand(fresh, false, 'usage', undefined, true));

    expect(result.pending).toBe(true);
    expect(result.report.state).toBe('pending');
    expect(result.report.byteSize).toBe(0);

    const jobs = await dataSource.query<{ payload: { reportId: string }; state: string }[]>(
      'SELECT payload, state FROM background_jobs WHERE owner_id = $1',
      [fresh],
    );

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.state).toBe('pending');
    expect((jobs[0]?.payload as { reportId: string }).reportId).toBe(result.report.id);
  });

  it('answers a second request of the day with the report that holds it', async () => {
    const first = await generate.execute(new GenerateReportCommand(owner, false));
    const second = await generate.execute(new GenerateReportCommand(owner, false));

    expect(second.created).toBe(false);
    expect(second.report.id).toBe(first.report.id);
  });

  it('answers a second request of the same shape with the report that holds it', async () => {
    const fresh = await anAccount('report-shape@example.com');

    const first = await generate.execute(
      new GenerateReportCommand(fresh, false, 'usage', { from: null, to: null, days: 30 }),
    );
    const second = await generate.execute(
      new GenerateReportCommand(fresh, false, 'usage', { from: null, to: null, days: 30 }),
    );

    expect(second.created).toBe(false);
    expect(second.report.id).toBe(first.report.id);
  });

  it('draws the document of the day once, however often it is asked for', async () => {
    const fresh = await anAccount('report-drawn-once@example.com');
    let drawn = 0;
    const counting = new GenerateReportHandler(
      new ReportMaker(
        new ReportAggregateRepository(dataSource),
        files,
        reports,
        {
          render: () => {
            drawn += 1;
            return Promise.resolve(Buffer.from('%PDF-1.4 the report'));
          },
        },
        loadConfiguration(),
        new MetricsService(),
      ),
      new JobRepository(dataSource),
      loadConfiguration(),
    );

    await counting.execute(new GenerateReportCommand(fresh, false));
    await counting.execute(new GenerateReportCommand(fresh, false));
    await counting.execute(new GenerateReportCommand(fresh, false));

    expect(drawn).toBe(1);
  });

  it('makes a new report when the caller forces one', async () => {
    const first = await generate.execute(new GenerateReportCommand(owner, false));
    const forced = await generate.execute(new GenerateReportCommand(owner, true));

    expect(forced.created).toBe(true);
    expect(forced.report.id).not.toBe(first.report.id);
    expect(forced.report.forced).toBe(true);
  });

  it('serves the document of the report by its own identifier', async () => {
    const result = await generate.execute(new GenerateReportCommand(owner, true));
    const file = await read.execute(new ReadReportFileQuery(owner, result.report.id));
    const document = await files.read(file.report.id);

    expect(document.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('finds no report that belongs to another account', async () => {
    const result = await generate.execute(new GenerateReportCommand(owner, true));

    await expect(read.execute(new ReadReportFileQuery(other, result.report.id))).rejects.toThrow(ReportNotFoundError);
  });

  it('finds no report that does not exist', async () => {
    await expect(read.execute(new ReadReportFileQuery(owner, '0d2f6a1c-1111-2222-3333-444455556666'))).rejects.toThrow(
      ReportNotFoundError,
    );
  });

  it('finds no report behind an identifier that is not one', async () => {
    await expect(read.execute(new ReadReportFileQuery(owner, 'not-an-identifier'))).rejects.toThrow(
      ReportNotFoundError,
    );
  });

  it('writes the document beside the reports', async () => {
    const result = await generate.execute(new GenerateReportCommand(owner, true));
    const document = await files.read(result.report.id);

    expect(result.report.filePath.endsWith(`${result.report.id}.pdf`)).toBe(true);
    expect(document.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});
