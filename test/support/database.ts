import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildDataSourceOptions } from '../../src/capabilities/service-runtime/persistence/data-source';
import { buildMigrations, readMigrationFiles } from '../../src/capabilities/service-runtime/persistence/migrations';

const workspaceRoot = join(__dirname, '..', '..');

export const migrationsDirectory = join(
  workspaceRoot,
  'src',
  'capabilities',
  'service-runtime',
  'persistence',
  'migrations',
);

export function testDatabaseName(): string {
  const name = process.env['TEST_DATABASE_NAME'];

  if (name === undefined || name.length === 0) {
    throw new Error('TEST_DATABASE_NAME is not set; the test helpers do not know which database they may touch');
  }

  return name;
}

export function assertTestDatabase(databaseName: string): void {
  const expected = testDatabaseName();

  if (databaseName !== expected) {
    throw new Error(
      `the test helpers refuse to run against the database "${databaseName}"; the test database is "${expected}"`,
    );
  }
}

export function buildTestDataSource(databaseName: string = testDatabaseName()): DataSource {
  assertTestDatabase(databaseName);

  return new DataSource(buildDataSourceOptions(loadConfiguration(), { databaseName }));
}

export async function migrateTestDatabase(): Promise<void> {
  const files = readMigrationFiles(migrationsDirectory);
  const dataSource = new DataSource(
    buildDataSourceOptions(loadConfiguration(), {
      databaseName: testDatabaseName(),
      migrations: buildMigrations(files),
    }),
  );

  try {
    await dataSource.initialize();
    await dataSource.runMigrations();
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

export async function truncateTestDatabase(): Promise<void> {
  const dataSource = buildTestDataSource();

  try {
    await dataSource.initialize();
    await dataSource.query('TRUNCATE TABLE users, tasks, ai_classifications RESTART IDENTITY CASCADE');
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}
