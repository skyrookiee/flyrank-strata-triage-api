import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { loadConfiguration } from './capabilities/service-runtime/configuration/configuration';
import { buildDataSourceOptions } from './capabilities/service-runtime/connection/data-source';
import { checkMigrationVersion } from './capabilities/service-runtime/persistence/migration-runner';
import { buildMigrations, readMigrationFiles } from './capabilities/service-runtime/persistence/migrations';

const MIGRATIONS_DIRECTORY = join(__dirname, 'capabilities', 'service-runtime', 'persistence', 'migrations');

async function run(): Promise<void> {
  const configuration = loadConfiguration();
  const files = readMigrationFiles(MIGRATIONS_DIRECTORY);
  const dataSource = new DataSource(
    buildDataSourceOptions(configuration.database, { migrations: buildMigrations(files) }),
  );

  try {
    await dataSource.initialize();

    const applied = await dataSource.runMigrations();
    if (applied.length === 0) {
      process.stdout.write('strata: no migration is pending; the schema is up to date\n');
    } else {
      for (const migration of applied) {
        process.stdout.write(`strata: applied the migration ${migration.name}\n`);
      }
    }

    await checkMigrationVersion(dataSource, files);
    process.stdout.write(`strata: the schema matches the ${files.length} migration file(s)\n`);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

run().then(
  () => {
    process.exit(0);
  },
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`strata: the migration runner failed: ${message}\n`);
    process.exit(1);
  },
);
