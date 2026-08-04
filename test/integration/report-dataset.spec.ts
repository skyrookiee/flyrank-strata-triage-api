import type { DataSource } from 'typeorm';
import { REPORT_DATASET_EMAIL, REPORT_DATASET_SIZE, seedReportDataset } from '../../src/seed/report-dataset';
import { buildTestDataSource } from '../support/database';

describe('the report dataset', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  async function counts(): Promise<{ tasks: number; attempts: number }> {
    const rows = await dataSource.query<{ tasks: string; attempts: string }[]>(
      `SELECT (SELECT count(*) FROM tasks t JOIN users u ON u.id = t.owner_id WHERE u.email = $1) AS tasks,
              (SELECT count(*) FROM ai_classifications a JOIN tasks t ON t.id = a.task_id JOIN users u ON u.id = t.owner_id WHERE u.email = $1) AS attempts`,
      [REPORT_DATASET_EMAIL],
    );

    return { tasks: Number(rows[0]?.tasks ?? 0), attempts: Number(rows[0]?.attempts ?? 0) };
  }

  it('writes a hundred and twenty tasks and attempts, and a second run keeps the same count', async () => {
    const first = await seedReportDataset(dataSource);

    expect(first.tasks).toBe(REPORT_DATASET_SIZE);
    expect(first.attempts).toBe(REPORT_DATASET_SIZE);
    expect(await counts()).toEqual({ tasks: REPORT_DATASET_SIZE, attempts: REPORT_DATASET_SIZE });

    const second = await seedReportDataset(dataSource);

    expect(second.tasks).toBe(REPORT_DATASET_SIZE);
    expect(await counts()).toEqual({ tasks: REPORT_DATASET_SIZE, attempts: REPORT_DATASET_SIZE });
  });

  it('writes the number it was asked for', async () => {
    const summary = await seedReportDataset(dataSource, 37);

    expect(summary.tasks).toBe(37);
    expect(summary.attempts).toBe(37);
    expect(await counts()).toEqual({ tasks: 37, attempts: 37 });
  });

  it('spreads the attempts over a period a report can draw', async () => {
    await seedReportDataset(dataSource);

    const rows = await dataSource.query<{ days: string; categories: string }[]>(
      `SELECT count(DISTINCT date_trunc('day', a.created_at))::text AS days,
              count(DISTINCT a.category)::text AS categories
         FROM ai_classifications a
         JOIN tasks t ON t.id = a.task_id
         JOIN users u ON u.id = t.owner_id
        WHERE u.email = $1`,
      [REPORT_DATASET_EMAIL],
    );

    expect(Number(rows[0]?.days)).toBeGreaterThanOrEqual(20);
    expect(Number(rows[0]?.categories)).toBeGreaterThanOrEqual(3);
  });
});
