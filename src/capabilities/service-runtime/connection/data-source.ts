import type { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import type { ServiceConfiguration } from '../configuration/configuration';
import type { MigrationClass } from '../persistence/migrations';

export const CONNECTION_POOL_SIZE = 10;
export const CONNECTION_TIMEOUT_MILLISECONDS = 5_000;
export const IDLE_TIMEOUT_MILLISECONDS = 30_000;
export const APPLICATION_NAME = 'strata';

export type ManagedEntity = new (...arguments_: never[]) => unknown;

export interface DataSourceSelection {
  readonly databaseName?: string;
  readonly entities?: readonly ManagedEntity[];
  readonly migrations?: readonly MigrationClass[];
}

export function buildDataSourceOptions(
  configuration: ServiceConfiguration,
  selection: DataSourceSelection = {},
): PostgresConnectionOptions {
  return {
    type: 'postgres',
    host: configuration.database.host,
    port: configuration.database.port,
    username: configuration.database.user,
    password: configuration.database.password,
    database: selection.databaseName ?? configuration.database.name,
    entities: [...(selection.entities ?? [])],
    migrations: [...(selection.migrations ?? [])],
    synchronize: false,
    migrationsRun: false,
    logging: false,
    poolSize: CONNECTION_POOL_SIZE,
    extra: {
      max: CONNECTION_POOL_SIZE,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MILLISECONDS,
      idleTimeoutMillis: IDLE_TIMEOUT_MILLISECONDS,
      application_name: APPLICATION_NAME,
    },
  };
}
