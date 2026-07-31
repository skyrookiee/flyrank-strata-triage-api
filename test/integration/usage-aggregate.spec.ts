import type { DataSource } from 'typeorm';
import { UsageHandler } from '../../src/capabilities/ai-triage/usage/usage.handler';
import { UsageStore } from '../../src/capabilities/ai-triage/usage/usage-store';
import { UsageQuery } from '../../src/capabilities/ai-triage/usage/usage.query';
import { TaskRepository } from '../../src/capabilities/task-management/persistence/task.repository';
import { buildTestDataSource } from '../support/database';

interface Attempt {
  readonly status: 'success' | 'repaired' | 'failed';
  readonly inputTokens?: number | null;
  readonly outputTokens?: number | null;
  readonly durationMs?: number | null;
  readonly createdAt: string;
}

const FROM = new Date('2026-10-01T00:00:00.000Z');
const TO = new Date('2026-10-25T00:00:00.000Z');

describe('the usage aggregate', () => {
  let dataSource: DataSource;
  let tasks: TaskRepository;
  let handler: UsageHandler;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
    tasks = new TaskRepository(dataSource);
    handler = new UsageHandler(new UsageStore(dataSource));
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

  async function anAttempt(taskId: string, attempt: Attempt): Promise<void> {
    const result =
      attempt.status === 'failed'
        ? { category: null, priority: null, confidence: null, reason: null, failure: 'unavailable' }
        : { category: 'bug', priority: 'high', confidence: 0.9, reason: 'because', failure: null };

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

  async function aDecision(
    ownerId: string,
    taskId: string,
    call: {
      readonly status: 'success' | 'failed';
      readonly decision: 'YES' | 'NO' | null;
      readonly inputTokens: number;
      readonly outputTokens: number;
      readonly durationMs: number;
      readonly createdAt: string;
    },
  ): Promise<void> {
    await dataSource.query(
      `INSERT INTO ai_decisions (owner_id, task_id, node_id, prompt_version, model, decision, status, input_tokens, output_tokens, duration_ms, failure_reason, created_at) VALUES ($1, $2, 'first', 'a-decision-version', 'a-model', $3, $4, $5, $6, $7, $8, $9)`,
      [
        ownerId,
        taskId,
        call.decision,
        call.status,
        call.inputTokens,
        call.outputTokens,
        call.durationMs,
        call.status === 'failed' ? 'ai_provider_timeout' : null,
        call.createdAt,
      ],
    );
  }

  async function theUsage(ownerId: string, from = FROM, to = TO) {
    const record = await handler.execute(new UsageQuery(ownerId, { from, to }));

    return record.totals;
  }

  it('counts the decisions of workflow runs in the totals and by kind', async () => {
    const owner = await anAccount('aggregate-decisions@example.com');
    const task = await aTask(owner);

    await anAttempt(task, {
      status: 'success',
      inputTokens: 100,
      outputTokens: 10,
      durationMs: 20,
      createdAt: '2026-10-10T10:00:00.000Z',
    });
    await aDecision(owner, task, {
      status: 'success',
      decision: 'YES',
      inputTokens: 200,
      outputTokens: 20,
      durationMs: 50,
      createdAt: '2026-10-10T11:00:00.000Z',
    });
    await aDecision(owner, task, {
      status: 'failed',
      decision: null,
      inputTokens: 400,
      outputTokens: 0,
      durationMs: 150,
      createdAt: '2026-10-10T12:00:00.000Z',
    });

    const record = await handler.execute(new UsageQuery(owner, { from: FROM, to: TO }));

    expect(record.totals.attempts).toBe(3);
    expect(record.totals.succeeded).toBe(2);
    expect(record.totals.failed).toBe(1);
    expect(record.totals.inputTokens).toBe(700);
    expect(record.kinds.classifications.attempts).toBe(1);
    expect(record.kinds.decisions.attempts).toBe(2);
    expect(record.kinds.decisions.succeeded).toBe(1);
    expect(record.kinds.decisions.failed).toBe(1);
  });

  it('counts the attempts by outcome', async () => {
    const owner = await anAccount('aggregate-counts@example.com');
    const task = await aTask(owner);

    for (let index = 0; index < 3; index += 1) {
      await anAttempt(task, { status: 'success', durationMs: 100, createdAt: '2026-10-10T10:00:00.000Z' });
    }
    for (let index = 0; index < 2; index += 1) {
      await anAttempt(task, { status: 'repaired', durationMs: 100, createdAt: '2026-10-10T11:00:00.000Z' });
    }
    await anAttempt(task, { status: 'failed', durationMs: 100, createdAt: '2026-10-10T12:00:00.000Z' });

    const totals = await theUsage(owner);

    expect(totals.attempts).toBe(6);
    expect(totals.succeeded).toBe(3);
    expect(totals.repaired).toBe(2);
    expect(totals.failed).toBe(1);
  });

  it('reports the repair rate as the share of usable answers that needed a repair', async () => {
    const owner = await anAccount('aggregate-rate@example.com');
    const task = await aTask(owner);

    for (let index = 0; index < 2; index += 1) {
      await anAttempt(task, { status: 'success', createdAt: '2026-10-11T10:00:00.000Z' });
    }
    for (let index = 0; index < 2; index += 1) {
      await anAttempt(task, { status: 'repaired', createdAt: '2026-10-11T11:00:00.000Z' });
    }

    expect((await theUsage(owner)).repairRate).toBe(0.5);
  });

  it('rounds the repair rate to two decimal places', async () => {
    const owner = await anAccount('aggregate-rate-rounded@example.com');
    const task = await aTask(owner);

    for (let index = 0; index < 9; index += 1) {
      await anAttempt(task, { status: 'success', createdAt: '2026-10-12T10:00:00.000Z' });
    }
    for (let index = 0; index < 2; index += 1) {
      await anAttempt(task, { status: 'repaired', createdAt: '2026-10-12T11:00:00.000Z' });
    }

    expect((await theUsage(owner)).repairRate).toBe(0.18);
  });

  it('excludes the failed attempts from the repair rate', async () => {
    const owner = await anAccount('aggregate-rate-failed@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-10-13T10:00:00.000Z' });
    await anAttempt(task, { status: 'failed', createdAt: '2026-10-13T11:00:00.000Z' });
    await anAttempt(task, { status: 'failed', createdAt: '2026-10-13T12:00:00.000Z' });

    expect((await theUsage(owner)).repairRate).toBe(0);
  });

  it('reports zeroed totals for an account with no attempt', async () => {
    const owner = await anAccount('aggregate-empty@example.com');

    expect(await theUsage(owner)).toEqual({
      attempts: 0,
      succeeded: 0,
      repaired: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
      avgDurationMs: 0,
      p95DurationMs: 0,
      repairRate: 0,
      inputTokensPerThousand: 0,
      outputTokensPerThousand: 0,
      totalTokensPerThousand: 0,
    });
  });

  it("counts none of another account's attempts", async () => {
    const owner = await anAccount('aggregate-owner@example.com');
    const other = await anAccount('aggregate-other@example.com');
    const ownerTask = await aTask(owner);
    const otherTask = await aTask(other);

    for (let index = 0; index < 3; index += 1) {
      await anAttempt(ownerTask, { status: 'success', createdAt: '2026-10-14T10:00:00.000Z' });
    }
    await anAttempt(ownerTask, { status: 'failed', createdAt: '2026-10-14T11:00:00.000Z' });
    for (let index = 0; index < 5; index += 1) {
      await anAttempt(otherTask, { status: 'success', createdAt: '2026-10-14T12:00:00.000Z' });
    }

    const totals = await theUsage(owner);

    expect(totals.attempts).toBe(4);
    expect(totals.succeeded).toBe(3);
    expect(totals.failed).toBe(1);
  });

  it('counts the attempt recorded at the lower bound and not the one at the upper bound', async () => {
    const owner = await anAccount('aggregate-boundaries@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: FROM.toISOString() });
    await anAttempt(task, { status: 'success', createdAt: TO.toISOString() });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-15T10:00:00.000Z' });

    expect((await theUsage(owner)).attempts).toBe(2);
  });

  it('reports the zeroed totals for attempts entirely outside the window', async () => {
    const owner = await anAccount('aggregate-outside@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', createdAt: '2026-09-01T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-11-01T10:00:00.000Z' });

    const totals = await theUsage(owner);

    expect(totals.attempts).toBe(0);
    expect(totals.inputTokens).toBe(0);
  });

  it('reports the mean and the 95th percentile of the recorded durations', async () => {
    const owner = await anAccount('aggregate-latency@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', durationMs: 100, createdAt: '2026-10-16T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', durationMs: 200, createdAt: '2026-10-16T11:00:00.000Z' });
    await anAttempt(task, { status: 'success', durationMs: 3000, createdAt: '2026-10-16T12:00:00.000Z' });

    const totals = await theUsage(owner);

    expect(totals.avgDurationMs).toBe(1100);
    expect(totals.p95DurationMs).toBe(3000);
  });

  it('leaves an attempt that recorded no duration out of the latency statistics', async () => {
    const owner = await anAccount('aggregate-no-duration@example.com');
    const task = await aTask(owner);

    await anAttempt(task, { status: 'success', durationMs: 400, createdAt: '2026-10-17T10:00:00.000Z' });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-17T11:00:00.000Z' });

    const totals = await theUsage(owner);

    expect(totals.attempts).toBe(2);
    expect(totals.avgDurationMs).toBe(400);
  });

  it('sums the recorded token counts', async () => {
    const owner = await anAccount('aggregate-tokens@example.com');
    const task = await aTask(owner);

    await anAttempt(task, {
      status: 'success',
      inputTokens: 1200,
      outputTokens: 300,
      createdAt: '2026-10-18T10:00:00.000Z',
    });
    await anAttempt(task, {
      status: 'success',
      inputTokens: 2412,
      outputTokens: 217,
      createdAt: '2026-10-18T11:00:00.000Z',
    });

    const totals = await theUsage(owner);

    expect(totals.inputTokens).toBe(3612);
    expect(totals.outputTokens).toBe(517);
  });

  it('counts an attempt that recorded no token counts and adds nothing to the totals', async () => {
    const owner = await anAccount('aggregate-no-tokens@example.com');
    const task = await aTask(owner);

    await anAttempt(task, {
      status: 'success',
      inputTokens: 500,
      outputTokens: 50,
      createdAt: '2026-10-19T10:00:00.000Z',
    });
    await anAttempt(task, { status: 'success', createdAt: '2026-10-19T11:00:00.000Z' });

    const totals = await theUsage(owner);

    expect(totals.attempts).toBe(2);
    expect(totals.inputTokens).toBe(500);
    expect(totals.outputTokens).toBe(50);
  });
});
