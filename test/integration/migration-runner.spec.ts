import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { buildTestDataSource } from '../support/database';
import { ensureBuilt, freePort, startService } from '../support/compiled-service';

const workspaceRoot = join(__dirname, '..', '..');
const runner = join(workspaceRoot, 'dist', 'migration-run.js');

const RUNNER_SCHEMA = 'runner_check';
const APPLICATION_SCHEMA = 'application_check';

interface RunnerResult {
  readonly status: number | null;
  readonly output: string;
}

function runRunner(overrides: Record<string, string | undefined> = {}): RunnerResult {
  const child = spawnSync(process.execPath, [runner], {
    cwd: workspaceRoot,
    env: { ...process.env, ...overrides },
    encoding: 'utf8',
    timeout: 60_000,
  });

  return { status: child.status, output: `${child.stdout ?? ''}${child.stderr ?? ''}` };
}

async function withDataSource<T>(
  work: (dataSource: Awaited<ReturnType<typeof buildTestDataSource>>) => Promise<T>,
): Promise<T> {
  const dataSource = buildTestDataSource();

  try {
    await dataSource.initialize();
    return await work(dataSource);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

async function resetSchema(schema: string): Promise<void> {
  await withDataSource(async (dataSource) => {
    await dataSource.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await dataSource.query(`CREATE SCHEMA ${schema}`);
  });
}

async function tablesIn(schema: string): Promise<string[]> {
  return withDataSource(async (dataSource) => {
    const rows = await dataSource.query<{ tablename: string }[]>(
      'SELECT tablename FROM pg_tables WHERE schemaname = $1 ORDER BY tablename',
      [schema],
    );
    return rows.map((row) => row.tablename);
  });
}

describe('the migration runner', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('applies the pending migrations and exits zero', async () => {
    await resetSchema(RUNNER_SCHEMA);

    const result = runRunner({ PGOPTIONS: `-c search_path=${RUNNER_SCHEMA}` });

    expect(result.status).toBe(0);
    expect(result.output).toContain('0001_initial_schema');
    expect(await tablesIn(RUNNER_SCHEMA)).toEqual(
      expect.arrayContaining(['ai_classifications', 'migrations', 'tasks', 'users']),
    );
  });

  it('applies nothing the second time and says so', async () => {
    await resetSchema(RUNNER_SCHEMA);
    runRunner({ PGOPTIONS: `-c search_path=${RUNNER_SCHEMA}` });

    const result = runRunner({ PGOPTIONS: `-c search_path=${RUNNER_SCHEMA}` });

    expect(result.status).toBe(0);
    expect(result.output).toContain('no migration is pending');
  });

  it('exits non-zero and names the migration the database records but the files do not have', async () => {
    await resetSchema(RUNNER_SCHEMA);
    runRunner({ PGOPTIONS: `-c search_path=${RUNNER_SCHEMA}` });

    await withDataSource(async (dataSource) => {
      await dataSource.query(
        `INSERT INTO ${RUNNER_SCHEMA}.migrations (timestamp, name) VALUES (1700000000009, '0009_missing_migration1700000000009')`,
      );
    });

    const result = runRunner({ PGOPTIONS: `-c search_path=${RUNNER_SCHEMA}` });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('0009_missing_migration');
  });

  it('exits non-zero and prints the failure when the database cannot be reached', () => {
    const started = Date.now();

    const result = runRunner({ DATABASE_PORT: '1' });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain('the migration runner failed');
    expect(Date.now() - started).toBeLessThan(30_000);
  });

  it('refuses to run against a database that is not the test database', () => {
    expect(() => buildTestDataSource('strata')).toThrow(/the test helpers refuse to run/);
  });

  it('leaves the schema alone when the application starts against one that was never migrated', async () => {
    await resetSchema(APPLICATION_SCHEMA);

    const port = await freePort();
    const service = await startService(port, { PGOPTIONS: `-c search_path=${APPLICATION_SCHEMA}` });

    try {
      expect(await tablesIn(APPLICATION_SCHEMA)).toEqual([]);
    } finally {
      await service.stop();
    }
  }, 60_000);
});
