import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addressOfTheService, applySql, createDatabase, dropDatabase, readSchema } from './database';
import { extractTheFile } from './rematch';
import type { SubjectResult } from './rematch';
import { compareSchemas } from './schema';

const WORKING_DIRECTORY = join(process.cwd(), '.rematch');

const MIGRATION_FILE = join(WORKING_DIRECTORY, 'migration.sql');

const SCRATCH_DATABASE = 'strata_rematch_generated';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runMigrationSubject(answer: string): Promise<SubjectResult> {
  const notes: string[] = [];

  mkdirSync(WORKING_DIRECTORY, { recursive: true });

  const sql = extractTheFile(answer);
  writeFileSync(MIGRATION_FILE, sql, 'utf8');
  notes.push(`the migration is ${sql.length} characters long`);

  const address = addressOfTheService();
  const scratch = { ...address, database: SCRATCH_DATABASE };

  await createDatabase(address, SCRATCH_DATABASE);
  notes.push(`the database ${SCRATCH_DATABASE} was created`);

  try {
    try {
      await applySql(scratch, sql);
    } catch (error) {
      return {
        subject: 'the migration',
        differences: [`the migration could not be applied to an empty database: ${messageOf(error)}`],
        notes,
      };
    }

    const generated = await readSchema(scratch);
    const handBuilt = await readSchema(address);
    const differences = compareSchemas(generated, handBuilt);

    notes.push(
      `the generated schema holds ${generated.tables.length} tables, the hand-built one ${handBuilt.tables.length}`,
    );

    return { subject: 'the migration', differences, notes };
  } finally {
    await dropDatabase(address, SCRATCH_DATABASE);
    notes.push(`the database ${SCRATCH_DATABASE} was dropped`);
  }
}
