import type { DataSource } from 'typeorm';
import { migrationFileName } from './migrations';
import type { MigrationFile } from './migrations';

export async function recordedMigrationNames(dataSource: DataSource): Promise<string[]> {
  const rows = await dataSource.query<{ name: string }[]>('SELECT name FROM "migrations" ORDER BY "id"');

  return rows.map((row) => row.name);
}

export async function checkMigrationVersion(dataSource: DataSource, files: readonly MigrationFile[]): Promise<void> {
  const recorded = await recordedMigrationNames(dataSource);
  const known = new Set(files.map((file) => file.name));
  const missing = recorded.map(migrationFileName).filter((name) => !known.has(name));

  if (missing.length > 0) {
    throw new MigrationVersionError(missing);
  }
}

export class MigrationVersionError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(
      `the database records the migration${missing.length === 1 ? '' : 's'} ${missing.map((name) => `"${name}"`).join(', ')}, ` +
        'but no file with that name is present; the schema is ahead of the code',
    );
    this.name = 'MigrationVersionError';
  }
}
