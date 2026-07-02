import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';

export interface MigrationFile {
  readonly name: string;
  readonly sql: string;
}

export type MigrationClass = new () => MigrationInterface;

const MIGRATION_TIMESTAMP_BASE = 1_700_000_000_000;

export function readMigrationFiles(directory: string): MigrationFile[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({
      name: name.slice(0, -'.sql'.length),
      sql: readFileSync(join(directory, name), 'utf8'),
    }));
}

export function recordedMigrationName(fileName: string): string {
  const ordinal = Number.parseInt(fileName, 10);
  const timestamp = String(MIGRATION_TIMESTAMP_BASE + ordinal);

  return `${fileName}${timestamp.padStart(13, '0')}`;
}

export function migrationFileName(recordedName: string): string {
  return recordedName.replace(/\d{13}$/, '');
}

export function buildMigrations(files: readonly MigrationFile[]): MigrationClass[] {
  return files.map((file) => {
    class SqlMigration implements MigrationInterface {
      readonly name = recordedMigrationName(file.name);

      async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(file.sql);
      }

      down(): Promise<void> {
        return Promise.reject(new Error(`the migration ${file.name} is never reverted`));
      }
    }

    return SqlMigration;
  });
}
