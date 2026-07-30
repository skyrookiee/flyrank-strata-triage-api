import type { DataSource } from 'typeorm';
import { DEMONSTRATION_EMAIL, DEMONSTRATION_TASKS, dueDescription } from '../../src/seed/demonstration-set';
import { runSeed, runSeedIfAbsent, DEMONSTRATION_SCHEDULE_CRON } from '../../src/seed/seed';
import { buildTestDataSource, truncateTestDatabase } from '../support/database';

describe('the seed', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await buildTestDataSource().initialize();
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await truncateTestDatabase();
  });

  it('writes the demonstration account, its eight tasks and its three attempts', async () => {
    const lines = await runSeed();

    expect(lines[0]).toBe(DEMONSTRATION_EMAIL);
    expect(lines[1]).toMatch(/^[A-Za-z2-9]{24}$/);
    expect(lines[2]).toBe('8');

    const account = await dataSource.query<{ id: string }[]>('SELECT id FROM users WHERE email = $1', [
      DEMONSTRATION_EMAIL,
    ]);

    expect(account).toHaveLength(1);

    const tasks = await dataSource.query<
      {
        title: string;
        status: string;
        priority: string;
        category: string;
        created_at: Date;
        updated_at: Date;
      }[]
    >('SELECT title, status, priority, category, created_at, updated_at FROM tasks WHERE owner_id = $1', [
      account[0]?.id,
    ]);

    expect(tasks).toHaveLength(8);

    for (const task of tasks) {
      if (task.title === 'Document the runbook for new operators') {
        continue;
      }

      expect(task.created_at.getTime()).toBe(task.updated_at.getTime());
    }

    const attempts = await dataSource.query<
      {
        task_id: string;
        status: string;
        confidence: number;
        duration_ms: number | null;
        input_tokens: number | null;
        output_tokens: number | null;
        model: string;
        prompt_version: string;
      }[]
    >(
      'SELECT task_id, status, confidence, duration_ms, input_tokens, output_tokens, model, prompt_version FROM ai_classifications',
    );

    expect(attempts).toHaveLength(3);

    for (const attempt of attempts) {
      expect(attempt.status).toBe('success');
      expect(attempt.duration_ms).toBeNull();
      expect(attempt.input_tokens).toBeNull();
      expect(attempt.output_tokens).toBeNull();
      expect(attempt.prompt_version).toBe('strata-classify-task.v1');
    }

    expect(lines.slice(3, 3 + DEMONSTRATION_TASKS.length)).toEqual(
      DEMONSTRATION_TASKS.map(
        (task) =>
          `${task.title} | ${task.status} | ${task.priority} | ${task.category} | ${task.confidence === null ? 'no' : 'yes'} | ${dueDescription(task.dueInDays)} | ${task.archived ? 'put away' : 'in hand'}`,
      ),
    );
    expect(lines[3 + DEMONSTRATION_TASKS.length]).toBe(
      `schedule | report | ${DEMONSTRATION_SCHEDULE_CRON} | every Monday at eight in the morning`,
    );
  });

  it('writes the moments of the life of the tasks of the demonstration set', async () => {
    await runSeed();

    const account = await dataSource.query<{ id: string }[]>('SELECT id FROM users WHERE email = $1', [
      DEMONSTRATION_EMAIL,
    ]);

    const tasks = await dataSource.query<
      {
        title: string;
        due_at: Date | null;
        archived_at: Date | null;
      }[]
    >('SELECT title, due_at, archived_at FROM tasks WHERE owner_id = $1', [account[0]?.id]);

    const late = tasks.find((task) => task.title === 'Checkout returns 500 on empty cart');
    const away = tasks.find((task) => task.title === 'Document the runbook for new operators');
    const undated = tasks.find((task) => task.title === 'Evaluate vector search for the task index');

    expect(late?.due_at).toBeInstanceOf(Date);
    expect(late?.archived_at).toBeNull();
    expect(away?.due_at).toBeNull();
    expect(away?.archived_at).toBeInstanceOf(Date);
    expect(undated?.due_at).toBeNull();
  });

  it('writes the demonstration a schedule that fires without a caller', async () => {
    await runSeed();

    const account = await dataSource.query<{ id: string }[]>('SELECT id FROM users WHERE email = $1', [
      DEMONSTRATION_EMAIL,
    ]);

    const schedules = await dataSource.query<
      { name: string; interval_minutes: number | null; cron: string | null; next_fire_at: Date }[]
    >('SELECT name, interval_minutes, cron, next_fire_at FROM job_schedules WHERE owner_id = $1', [
      (account[0] as { id: string }).id,
    ]);

    expect(schedules).toHaveLength(1);
    expect(schedules[0]?.name).toBe('report');
    expect(schedules[0]?.cron).toBe(DEMONSTRATION_SCHEDULE_CRON);
    expect(schedules[0]?.interval_minutes).toBeNull();
    expect(schedules[0]?.next_fire_at.getTime()).toBeGreaterThan(Date.now());
  });

  it('leaves exactly the same demonstration set when it runs twice', async () => {
    const first = await runSeed();
    const second = await runSeed();

    expect(second[0]).toBe(first[0]);
    expect(second[2]).toBe(first[2]);
    expect(second.slice(3)).toEqual(first.slice(3));
    expect(second[1]).not.toBe(first[1]);

    const counts = await dataSource.query<{ users: string; tasks: string; ai_classifications: string }[]>(
      'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM ai_classifications) AS ai_classifications',
    );

    expect(counts[0]).toEqual({ users: '1', tasks: '8', ai_classifications: '3' });
  });

  it('refuses a production environment before it writes anything', async () => {
    await withEnvironment({ NODE_ENV: 'production' }, async () => {
      await expect(runSeed()).rejects.toThrow('the seed refuses to run with NODE_ENV=production');
    });

    const counts = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM users');

    expect(counts[0]?.count).toBe('0');
  });

  it('refuses a database it cannot reach, and names the variables it reads', async () => {
    await withEnvironment({ DATABASE_PORT: '1' }, async () => {
      await expect(runSeed()).rejects.toThrow(
        /the database could not be reached.*DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER and DATABASE_PASSWORD/s,
      );
    });

    const counts = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM users');

    expect(counts[0]?.count).toBe('0');
  });

  it('refuses a database without the schema, and names the command that applies it', async () => {
    await withEnvironment({ DATABASE_NAME: 'postgres' }, async () => {
      await expect(runSeed()).rejects.toThrow(
        /the table users, tasks, ai_classifications, job_schedules is missing.*npm run migration:run/s,
      );
    });

    const counts = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM users');

    expect(counts[0]?.count).toBe('0');
  });
});

describe('the automatic seed', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await buildTestDataSource().initialize();
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await truncateTestDatabase();
  });

  it('writes the demonstration set when it is not there', async () => {
    const lines = await runSeedIfAbsent();

    expect(lines[0]).toBe(DEMONSTRATION_EMAIL);
    expect(lines[1]).toMatch(/^[A-Za-z2-9]{24}$/);
    expect(lines[2]).toBe('8');
  });

  it('writes nothing when the set is already there, and says so', async () => {
    await runSeedIfAbsent();

    const second = await runSeedIfAbsent();

    expect(second).toEqual(['the demonstration set is already there; nothing was written']);
  });

  it('leaves the account and its tasks as they were when the set is already there', async () => {
    await runSeedIfAbsent();

    const before = await dataSource.query<{ password_hash: string; tasks: string }[]>(
      `SELECT u.password_hash AS password_hash, (SELECT count(*) FROM tasks WHERE owner_id = u.id) AS tasks
         FROM users u WHERE u.email = $1`,
      [DEMONSTRATION_EMAIL],
    );

    await runSeedIfAbsent();

    const after = await dataSource.query<{ password_hash: string; tasks: string }[]>(
      `SELECT u.password_hash AS password_hash, (SELECT count(*) FROM tasks WHERE owner_id = u.id) AS tasks
         FROM users u WHERE u.email = $1`,
      [DEMONSTRATION_EMAIL],
    );

    expect(after[0]).toEqual(before[0]);
    expect(after[0]?.tasks).toBe('8');
  });

  it('does not duplicate the set when it runs twice', async () => {
    await runSeedIfAbsent();
    await runSeedIfAbsent();

    const counts = await dataSource.query<{ users: string; tasks: string; ai_classifications: string }[]>(
      'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM ai_classifications) AS ai_classifications',
    );

    expect(counts[0]).toEqual({ users: '1', tasks: '8', ai_classifications: '3' });
  });

  it('refuses a production environment before it writes anything', async () => {
    await withEnvironment({ NODE_ENV: 'production' }, async () => {
      await expect(runSeedIfAbsent()).rejects.toThrow('the seed refuses to run with NODE_ENV=production');
    });

    const counts = await dataSource.query<{ count: string }[]>('SELECT count(*) FROM users');

    expect(counts[0]?.count).toBe('0');
  });
});

async function withEnvironment(values: Record<string, string>, action: () => Promise<void>): Promise<void> {
  const originals = new Map<string, string | undefined>();

  for (const [name, value] of Object.entries(values)) {
    originals.set(name, process.env[name]);
    process.env[name] = value;
  }

  try {
    await action();
  } finally {
    for (const [name, value] of originals) {
      if (value === undefined) {
        delete process.env[name];
        continue;
      }

      process.env[name] = value;
    }
  }
}
