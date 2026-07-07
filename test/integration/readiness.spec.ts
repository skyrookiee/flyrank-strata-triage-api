import request from 'supertest';
import { DataSource } from 'typeorm';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildDataSourceOptions } from '../../src/capabilities/service-runtime/connection/data-source';
import { DatabaseConnection } from '../../src/capabilities/service-runtime/connection/connection.module';
import { createApplication } from '../support/application';
import { buildTestDataSource } from '../support/database';

const SCHEMA_CHECK =
  "SELECT to_regclass('public.users')::text AS users, to_regclass('public.tasks')::text AS tasks, to_regclass('public.ai_classifications')::text AS ai_classifications";

describe('the readiness check against the migrated database', () => {
  it('resolves the three relations and writes nothing', async () => {
    const dataSource = buildTestDataSource();

    try {
      await dataSource.initialize();
      const rows =
        await dataSource.query<{ users: string | null; tasks: string | null; ai_classifications: string | null }[]>(
          SCHEMA_CHECK,
        );

      expect(rows[0]?.users).not.toBeNull();
      expect(rows[0]?.tasks).not.toBeNull();
      expect(rows[0]?.ai_classifications).not.toBeNull();

      const tables = await dataSource.query<{ tablename: string }[]>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('users', 'tasks', 'ai_classifications')",
      );
      expect(tables).toHaveLength(3);
    } finally {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
  });

  it('resolves no relation in a reachable database whose schema was never created', async () => {
    const dataSource = new DataSource(
      buildDataSourceOptions(loadConfiguration().database, { databaseName: 'postgres' }),
    );

    try {
      await dataSource.initialize();
      const rows =
        await dataSource.query<{ users: string | null; tasks: string | null; ai_classifications: string | null }[]>(
          SCHEMA_CHECK,
        );

      expect(rows[0]?.users).toBeNull();
      expect(rows[0]?.tasks).toBeNull();
      expect(rows[0]?.ai_classifications).toBeNull();

      const tables = await dataSource.query<{ tablename: string }[]>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('users', 'tasks', 'ai_classifications')",
      );
      expect(tables).toHaveLength(0);
    } finally {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
  });

  it('answers 200 with the database reported up', async () => {
    const app = await createApplication();

    try {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: 'ok',
        database: 'up',
        timestamp: expect.any(String),
      });
    } finally {
      await app.close();
    }
  });

  it('closes the pool safely when the data source was never opened', async () => {
    const dataSource = new DataSource({ type: 'postgres' });
    const connection = new DatabaseConnection(dataSource);

    expect(dataSource.isInitialized).toBe(false);
    await expect(connection.onApplicationShutdown()).resolves.toBeUndefined();
  });
});
