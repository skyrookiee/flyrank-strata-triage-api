import type { DataSource } from 'typeorm';
import { AttemptStore } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import { UsageHandler } from '../../src/capabilities/ai-triage/usage/usage.handler';
import { UsageQuery } from '../../src/capabilities/ai-triage/usage/usage.query';
import { ReportAggregateRepository } from '../../src/capabilities/task-management/reporting/report-aggregate.repository';
import { toReportAggregate } from '../../src/capabilities/task-management/reporting/report-data';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildTestDataSource } from '../support/database';

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');

describe('the report aggregate', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let attempts: AttemptStore;
  let usage: UsageHandler;
  let report: ReportAggregateRepository;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
    attempts = new AttemptStore(dataSource);
    usage = new UsageHandler(attempts);
    report = new ReportAggregateRepository(dataSource);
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

  async function aTask(ownerId: string): Promise<string> {
    const task = await tasks.insert({ ownerId, title: 'A task', description: 'A body', now: new Date() });

    return task.id;
  }

  async function aTaskMadeOn(ownerId: string, title: string, createdAt: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO tasks (owner_id, title, description, status, priority, created_at)
       VALUES ($1, $2, 'A body', 'open', 'medium', $3)
       RETURNING id`,
      [ownerId, title, createdAt],
    );

    return (rows[0] as { id: string }).id;
  }

  async function aTaskFinishedIn(
    ownerId: string,
    title: string,
    completedAt: string,
    createdAt: string,
  ): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO tasks (owner_id, title, description, status, priority, completed_at, created_at)
       VALUES ($1, $2, 'A body', 'done', 'medium', $3, $4)
       RETURNING id`,
      [ownerId, title, completedAt, createdAt],
    );

    return (rows[0] as { id: string }).id;
  }

  async function aTaskWithStatus(ownerId: string, title: string, status: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO tasks (owner_id, title, description, status, priority, created_at)
       VALUES ($1, $2, 'A body', $3, 'medium', '2026-10-02T12:00:00.000Z')
       RETURNING id`,
      [ownerId, title, status],
    );

    return (rows[0] as { id: string }).id;
  }

  async function aTaskWithDueDate(ownerId: string, title: string, dueAt: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      `INSERT INTO tasks (owner_id, title, description, status, priority, due_at, created_at)
       VALUES ($1, $2, 'A body', 'open', 'medium', $3, '2026-10-02T12:00:00.000Z')
       RETURNING id`,
      [ownerId, title, dueAt],
    );

    return (rows[0] as { id: string }).id;
  }

  async function anAttempt(
    taskId: string,
    attempt: {
      readonly status: 'success' | 'repaired' | 'failed';
      readonly category?: string | null;
      readonly inputTokens?: number | null;
      readonly outputTokens?: number | null;
      readonly durationMs?: number | null;
      readonly createdAt: string;
    },
  ): Promise<void> {
    const result =
      attempt.status === 'failed'
        ? { category: null, priority: null, confidence: null, reason: null, failure: 'unavailable' }
        : { category: attempt.category ?? 'bug', priority: 'high', confidence: 0.9, reason: 'because', failure: null };

    await dataSource.query(
      `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, failure_reason, model, prompt_version, input_tokens, output_tokens, duration_ms, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'a-model', 'a-version', $8, $9, $10, $11)`,
      [
        taskId,
        attempt.status,
        result.category,
        result.priority,
        result.confidence,
        result.reason,
        result.failure,
        attempt.inputTokens ?? null,
        attempt.outputTokens ?? null,
        attempt.durationMs ?? null,
        attempt.createdAt,
      ],
    );
  }

  it('counts the same totals as the account\u2019s own usage aggregate', async () => {
    const owner = await anAccount('report-totals@example.com');
    const task = await aTask(owner);

    await anAttempt(task, {
      status: 'success',
      durationMs: 100,
      inputTokens: 300,
      createdAt: '2026-10-10T10:00:00.000Z',
    });
    await anAttempt(task, {
      status: 'repaired',
      durationMs: 200,
      inputTokens: 200,
      createdAt: '2026-10-10T11:00:00.000Z',
    });
    await anAttempt(task, { status: 'failed', durationMs: 300, createdAt: '2026-10-11T12:00:00.000Z' });

    const totals = await usage.execute(new UsageQuery(owner, { from: FROM, to: TO }));
    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.totals).toEqual(totals.totals);
  });

  it('counts the attempts of each day', async () => {
    const owner = await anAccount('report-breakdown@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T23:59:59.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-11T00:00:00.000Z' });

    const breakdown = toReportAggregate(await report.aggregate(owner, FROM, TO)).breakdown;

    expect(breakdown).toHaveLength(2);
    expect(breakdown[0]?.day).toBe('2026-10-10');
    expect(breakdown[0]?.attempts).toBe(2);
    expect(breakdown[0]?.answered).toBe(2);
    expect(breakdown[1]?.day).toBe('2026-10-11');
    expect(breakdown[1]?.attempts).toBe(1);
    expect(breakdown[1]?.answered).toBe(1);
  });

  it('counts the attempts of each day that ended in an answer', async () => {
    const owner = await anAccount('report-answered@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T10:00:00.000Z' });
    await anAttempt(task, { status: 'repaired', createdAt: '2026-10-10T11:00:00.000Z' });
    await anAttempt(task, { status: 'failed', createdAt: '2026-10-10T12:00:00.000Z' });

    const breakdown = toReportAggregate(await report.aggregate(owner, FROM, TO)).breakdown;

    expect(breakdown[0]?.attempts).toBe(3);
    expect(breakdown[0]?.answered).toBe(2);
  });

  it('counts the tasks of each day of the period', async () => {
    const owner = await anAccount('report-task-days@example.com');

    await aTaskMadeOn(owner, 'A task of the first day', '2026-10-10T12:00:00.000Z');
    await aTaskMadeOn(owner, 'Another task of the first day', '2026-10-10T18:00:00.000Z');
    await aTaskMadeOn(owner, 'A task of the second day', '2026-10-11T12:00:00.000Z');

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.taskDays).toHaveLength(2);
    expect(aggregate.taskDays[0]?.day).toBe('2026-10-10');
    expect(aggregate.taskDays[0]?.tasks).toBe(2);
    expect(aggregate.taskDays[1]?.day).toBe('2026-10-11');
    expect(aggregate.taskDays[1]?.tasks).toBe(1);
  });

  it('counts the tasks that were finished in the period, not the ones that are done', async () => {
    const owner = await anAccount('report-finished@example.com');

    await aTaskFinishedIn(
      owner,
      'A task finished in the period',
      '2026-10-10T12:00:00.000Z',
      '2026-09-01T12:00:00.000Z',
    );
    await aTaskFinishedIn(
      owner,
      'A task finished before the period',
      '2026-09-10T12:00:00.000Z',
      '2026-09-01T12:00:00.000Z',
    );
    await aTaskFinishedIn(
      owner,
      'A task made and finished in the period',
      '2026-10-05T12:00:00.000Z',
      '2026-10-02T12:00:00.000Z',
    );
    await aTaskWithStatus(owner, 'A task that is not finished', 'open');

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.tasks.finished).toBe(2);
    expect(aggregate.tasks.done).toBe(1);
  });

  it('counts the work that is in hand', async () => {
    const owner = await anAccount('report-in-hand@example.com');

    await aTaskWithStatus(owner, 'A task that is open', 'open');
    await aTaskWithStatus(owner, 'A task in progress', 'in_progress');
    await aTaskWithStatus(owner, 'A task that is done', 'done');

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.tasks.open).toBe(1);
    expect(aggregate.tasks.inProgress).toBe(1);
    expect(aggregate.tasks.inHand).toBe(2);
  });

  it('names the tasks that are late, oldest first', async () => {
    const owner = await anAccount('report-late@example.com');

    await aTaskWithDueDate(owner, 'A task that is later', '2026-10-15T12:00:00.000Z');
    await aTaskWithDueDate(owner, 'A task that is late', '2026-10-05T12:00:00.000Z');
    await aTaskWithDueDate(owner, 'A task that is not late', '2030-12-15T12:00:00.000Z');

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.lateTasks).toHaveLength(2);
    expect(aggregate.lateTasks[0]?.title).toBe('A task that is late');
    expect(aggregate.lateTasks[0]?.dueAt.toISOString()).toBe('2026-10-05T12:00:00.000Z');
    expect(aggregate.lateTasks[0]?.lateByMs).toBeGreaterThan(0);
    expect(aggregate.lateTasks[1]?.title).toBe('A task that is later');
  });

  it('takes the busiest categories', async () => {
    const owner = await anAccount('report-categories@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', category: 'bug', createdAt: '2026-10-10T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', category: 'bug', createdAt: '2026-10-10T11:00:00.000Z' });
    await anAttempt(task, { status: 'success', category: 'chore', createdAt: '2026-10-10T12:00:00.000Z' });

    const categories = toReportAggregate(await report.aggregate(owner, FROM, TO)).topCategories;

    expect(categories[0]?.category).toBe('bug');
    expect(categories[0]?.attempts).toBe(2);
    expect(categories[1]?.category).toBe('chore');
  });

  it('lists the account\u2019s own attempts newest first', async () => {
    const owner = await anAccount('report-entries@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-12T10:00:00.000Z' });

    const rows = toReportAggregate(await report.aggregate(owner, FROM, TO)).entries;

    expect(rows).toHaveLength(2);
    expect(rows[0]?.createdAt.toISOString()).toBe('2026-10-12T10:00:00.000Z');
    expect(rows[1]?.createdAt.toISOString()).toBe('2026-10-10T10:00:00.000Z');
    expect(rows[0]?.model).toBe('a-model');
  });

  it('counts none of another account\u2019s attempts', async () => {
    const owner = await anAccount('report-owner@example.com');
    const other = await anAccount('report-other@example.com');
    const ownerTask = await aTask(owner);
    const otherTask = await aTask(other);

    await anAttempt(ownerTask, { status: 'success', createdAt: '2026-10-14T10:00:00.000Z' });
    await anAttempt(otherTask, { status: 'success', createdAt: '2026-10-14T11:00:00.000Z' });

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.totals.attempts).toBe(1);
    expect(aggregate.entries).toHaveLength(1);
  });

  it('leaves an attempt outside the window out', async () => {
    const owner = await anAccount('report-window@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-09-30T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-26T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-15T10:00:00.000Z' });

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.totals.attempts).toBe(1);
    expect(aggregate.entries).toHaveLength(1);
  });

  it('counts the window before the period as well', async () => {
    const owner = await anAccount('report-previous@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-09-20T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-09-25T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T10:00:00.000Z' });

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.totals.attempts).toBe(1);
    expect(aggregate.previous.attempts).toBe(2);
  });

  it('counts no window before when there was none', async () => {
    const owner = await anAccount('report-no-previous@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-10-10T10:00:00.000Z' });

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.previous.attempts).toBe(0);
  });

  it('reports an account with no attempt as zeroed totals and empty lists', async () => {
    const owner = await anAccount('report-empty@example.com');

    const aggregate = toReportAggregate(await report.aggregate(owner, FROM, TO));

    expect(aggregate.totals.attempts).toBe(0);
    expect(aggregate.totals.inputTokens).toBe(0);
    expect(aggregate.breakdown).toEqual([]);
    expect(aggregate.topCategories).toEqual([]);
    expect(aggregate.entries).toEqual([]);
  });
});
