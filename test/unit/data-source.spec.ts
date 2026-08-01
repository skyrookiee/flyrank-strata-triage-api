import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import {
  APPLICATION_NAME,
  buildDataSourceOptions,
  CONNECTION_POOL_SIZE,
  CONNECTION_TIMEOUT_MILLISECONDS,
  IDLE_TIMEOUT_MILLISECONDS,
  STATEMENT_TIMEOUT_MILLISECONDS,
} from '../../src/capabilities/service-runtime/connection/data-source';

const configuration = parseConfiguration({
  JWT_SECRET: 'a-signing-secret-that-is-long-enough',
  DATABASE_PASSWORD: 'a-database-password',
  AI_ENABLED: 'false',
});

describe('the data source the application builds', () => {
  it('never creates or changes the schema', () => {
    const options = buildDataSourceOptions(configuration.database);

    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
  });

  it('manages no entity and no migration', () => {
    const options = buildDataSourceOptions(configuration.database);

    expect(options.entities).toEqual([]);
    expect(options.migrations).toEqual([]);
  });

  it('takes the connection target from the configuration', () => {
    const options = buildDataSourceOptions(configuration.database);

    expect(options.type).toBe('postgres');
    expect(options.host).toBe(configuration.database.host);
    expect(options.port).toBe(configuration.database.port);
    expect(options.username).toBe(configuration.database.user);
    expect(options.password).toBe(configuration.database.password);
    expect(options.database).toBe(configuration.database.name);
  });

  it('bounds the pool at ten connections', () => {
    const options = buildDataSourceOptions(configuration.database);
    const extra = options.extra as Record<string, unknown>;

    expect(options.poolSize).toBe(10);
    expect(extra['max']).toBe(10);
    expect(extra['connectionTimeoutMillis']).toBe(5_000);
    expect(extra['idleTimeoutMillis']).toBe(30_000);
    expect(extra['statement_timeout']).toBe(30_000);
    expect(extra['query_timeout']).toBe(30_000);
    expect(extra['application_name']).toBe('strata');
  });

  it('keeps the ORM statement log off', () => {
    expect(buildDataSourceOptions(configuration.database).logging).toBe(false);
  });

  it('points at another database when the caller names one', () => {
    const options = buildDataSourceOptions(configuration.database, { databaseName: 'strata_test' });

    expect(options.database).toBe('strata_test');
  });

  it('exports the connection limits it uses', () => {
    expect(CONNECTION_POOL_SIZE).toBe(10);
    expect(CONNECTION_TIMEOUT_MILLISECONDS).toBe(5_000);
    expect(IDLE_TIMEOUT_MILLISECONDS).toBe(30_000);
    expect(STATEMENT_TIMEOUT_MILLISECONDS).toBe(30_000);
    expect(APPLICATION_NAME).toBe('strata');
  });
});
