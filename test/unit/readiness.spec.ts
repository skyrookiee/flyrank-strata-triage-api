import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import { ReadinessController } from '../../src/capabilities/service-runtime/readiness.controller';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';

interface SchemaRelations {
  readonly users: string | null;
  readonly tasks: string | null;
  readonly ai_classifications: string | null;
}

function responseDouble(): { status: jest.Mock; response: Response } {
  const response = { status: jest.fn() };
  response.status.mockReturnValue(response);

  return { status: response.status, response: response as unknown as Response };
}

function dataSourceThatAnswers(rows: SchemaRelations[]): DataSource {
  return { query: jest.fn().mockResolvedValue(rows) } as unknown as DataSource;
}

function dataSourceThatThrows(): DataSource {
  return { query: jest.fn().mockRejectedValue(new Error('the database is unreachable')) } as unknown as DataSource;
}

describe('readiness', () => {
  it('answers that the database is up when the schema is there', async () => {
    const dataSource = dataSourceThatAnswers([
      { users: 'users', tasks: 'tasks', ai_classifications: 'ai_classifications' },
    ]);
    const { status, response } = responseDouble();

    const answer = await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    expect(status).toHaveBeenCalledWith(200);
    expect(answer.status).toBe('ok');
    expect(answer.database).toBe('up');
    expect(answer.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('answers that the database is down when the query fails, and lets no exception escape', async () => {
    const dataSource = dataSourceThatThrows();
    const { status, response } = responseDouble();

    const answer = await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    expect(status).toHaveBeenCalledWith(503);
    expect(answer.status).toBe('degraded');
    expect(answer.database).toBe('down');
  });

  it('answers that the database is down when one of the relations is missing', async () => {
    const dataSource = dataSourceThatAnswers([
      { users: 'users', tasks: null, ai_classifications: 'ai_classifications' },
    ]);
    const { status, response } = responseDouble();

    const answer = await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    expect(status).toHaveBeenCalledWith(503);
    expect(answer.status).toBe('degraded');
    expect(answer.database).toBe('down');
  });

  it('answers that the database is down when the query returns no relation at all', async () => {
    const dataSource = dataSourceThatAnswers([]);
    const { status, response } = responseDouble();

    const answer = await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    expect(status).toHaveBeenCalledWith(503);
    expect(answer.database).toBe('down');
  });

  it('carries the three health members and none of the envelope members', async () => {
    const dataSource = dataSourceThatThrows();
    const { response } = responseDouble();

    const answer = await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    expect(Object.keys(answer).sort()).toEqual(['database', 'status', 'timestamp']);
    expect(answer).not.toHaveProperty('code');
    expect(answer).not.toHaveProperty('requestId');
    expect(answer).not.toHaveProperty('statusCode');
  });

  it('checks the relations of the public schema in one statement', async () => {
    const dataSource = dataSourceThatAnswers([
      { users: 'users', tasks: 'tasks', ai_classifications: 'ai_classifications' },
    ]);
    const { response } = responseDouble();

    await new ReadinessController(dataSource, new RouteCatalog()).readiness(response);

    const query = (dataSource.query as jest.Mock).mock.calls[0]?.[0] as string;
    expect(query).toContain("to_regclass('public.users')");
    expect(query).toContain("to_regclass('public.tasks')");
    expect(query).toContain("to_regclass('public.ai_classifications')");
  });
});
