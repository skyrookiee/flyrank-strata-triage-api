import type { DataSource } from 'typeorm';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { toReportAggregate } from '../../src/capabilities/task-management/reporting/report-data';
import { buildTestDataSource } from '../support/database';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');

describe('the work the account did in the period', () => {
  let dataSource: DataSource;
  let report: ReportAggregateRepository;
  let owner: string;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    report = new ReportAggregateRepository(dataSource);

    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['report-operations@example.com', 'hash'],
    );
    owner = (rows[0] as { id: string }).id;

    await dataSource.query(
      `INSERT INTO tasks (owner_id, title, description, status, priority, category, created_at)
       VALUES ($1, 'An open task', '', 'open', 'high', 'bug', $2),
              ($1, 'A task in progress', '', 'in_progress', 'low', NULL, $2),
              ($1, 'A task that is done', '', 'done', 'medium', 'feature', $2)`,
      [owner, '2026-10-10T10:00:00.000Z'],
    );

    await dataSource.query(
      `INSERT INTO tasks (owner_id, title, description, status, priority, category, due_at, created_at)
       VALUES ($1, 'A task that is late', '', 'open', 'low', NULL, $3, $2),
              ($1, 'A task that is done and was late', '', 'done', 'low', NULL, $3, $2),
              ($1, 'A task that is put away', '', 'open', 'low', NULL, NULL, $2)`,
      [owner, '2026-10-10T10:00:00.000Z', '2020-10-10T10:00:00.000Z'],
    );

    await dataSource.query('UPDATE tasks SET archived_at = $2 WHERE owner_id = $1 AND title = $3', [
      owner,
      '2026-10-12T10:00:00.000Z',
      'A task that is put away',
    ]);

    const workflow = await dataSource.query<{ id: string }[]>(
      `INSERT INTO workflows (owner_id, name, graph) VALUES ($1, 'A workflow', '{"nodes":[]}'::jsonb) RETURNING id`,
      [owner],
    );
    const workflowId = (workflow[0] as { id: string }).id;

    await dataSource.query(
      `INSERT INTO workflow_runs (owner_id, workflow_id, task_id, state, started_at, finished_at)
       VALUES ($1, $2, (SELECT id FROM tasks WHERE owner_id = $1 LIMIT 1), 'failed', $3, $4)`,
      [owner, workflowId, '2026-10-11T10:00:00.000Z', '2026-10-11T10:00:02.000Z'],
    );

    const run = await dataSource.query<{ id: string }[]>('SELECT id FROM workflow_runs WHERE owner_id = $1 LIMIT 1', [
      owner,
    ]);

    await dataSource.query(
      `INSERT INTO workflow_run_steps (run_id, position, node_id, answer, outcome, failure_reason, elapsed_ms, attempts)
       VALUES ($1, 1, 'the-node-that-failed', NULL, 'failed', 'the answer was refused', 2000, 1)`,
      [(run[0] as { id: string }).id],
    );
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('counts the tasks the account made and where they stand', async () => {
    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.tasks.tasks).toBe(6);
    expect(aggregate.tasks.open).toBe(3);
    expect(aggregate.tasks.inProgress).toBe(1);
    expect(aggregate.tasks.done).toBe(2);
    expect(aggregate.tasks.highPriority).toBe(1);
    expect(aggregate.tasks.classified).toBe(2);
  });

  it('counts the tasks that are late and the tasks that are put away', async () => {
    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.tasks.withADueDate).toBe(2);
    expect(aggregate.tasks.overdue).toBe(1);
    expect(aggregate.tasks.archived).toBe(1);
  });

  it('counts the runs the account made and how they ended', async () => {
    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.runs.runs).toBe(1);
    expect(aggregate.runs.failed).toBe(1);
    expect(aggregate.runs.completed).toBe(0);
    expect(aggregate.runs.averageDurationMs).toBe(2000);
  });

  it('names the nodes that failed the most', async () => {
    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.failingNodes).toHaveLength(1);
    expect(aggregate.failingNodes[0]?.nodeId).toBe('the-node-that-failed');
    expect(aggregate.failingNodes[0]?.failures).toBe(1);
  });

  it('counts nothing when the account did nothing', async () => {
    const other = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      ['report-operations-empty@example.com', 'hash'],
    );

    const aggregate = toReportAggregate(await report.aggregate((other[0] as { id: string }).id, FROM, TO));

    expect(aggregate.tasks.tasks).toBe(0);
    expect(aggregate.runs.runs).toBe(0);
    expect(aggregate.failingNodes).toEqual([]);
  });
});
