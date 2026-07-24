import type { INestApplication } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { createApplication } from '../support/application';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';

interface PageBody {
  readonly items: TaskBody[];
  readonly total: number;
}

interface TaskBody {
  readonly id: string;
  readonly status: string;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  readonly archivedAt: string | null;
}

describe('the life of a task against the database', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let tokens: TokenService;
  let owner: string;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    tokens = app.get(TokenService);

    const registered = await commandBus.execute(new RegisterAccountCommand('life@example.com', PASSWORD));
    owner = registered.id;
  });

  afterAll(async () => {
    await app.close();
  });

  function credential(): string {
    const token = tokens.issue({ id: owner, email: 'life@example.com' });

    return `Bearer ${token.accessToken}`;
  }

  async function amend(body: Record<string, unknown>): Promise<TaskBody> {
    const created = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential())
      .send({ title: 'A task' });
    const task = created.body as TaskBody;

    const amended = await request(app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential())
      .send(body);

    expect(amended.status).toBe(200);

    return amended.body as TaskBody;
  }

  it('keeps the date the task is due', async () => {
    const created = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential())
      .send({ title: 'A task', dueAt: '2026-10-21T12:00:00.000Z' });

    expect(created.status).toBe(201);

    const body = created.body as TaskBody;

    expect(body.dueAt).toBe('2026-10-21T12:00:00.000Z');
  });

  it('keeps the moment the task was finished', async () => {
    const body = await amend({ status: 'done' });

    expect(body.status).toBe('done');
    expect(body.completedAt).not.toBeNull();
  });

  it('forgets the moment the task was finished when it is opened again', async () => {
    const body = await amend({ status: 'open' });

    expect(body.status).toBe('open');
    expect(body.completedAt).toBeNull();
  });

  it('keeps the moment the task was put away', async () => {
    const body = await amend({ archived: true });

    expect(body.archivedAt).not.toBeNull();
  });

  it('takes the task out of the drawer', async () => {
    const body = await amend({ archived: false });

    expect(body.archivedAt).toBeNull();
  });

  it('reads the tasks that are late, the tasks that are coming and the tasks with no date', async () => {
    const listed = await commandBus.execute(new RegisterAccountCommand('due-filter@example.com', PASSWORD));
    const token = tokens.issue({ id: listed.id, email: 'due-filter@example.com' });
    const authorization = `Bearer ${token.accessToken}`;

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    for (const due of [yesterday, tomorrow, null]) {
      await request(app.getHttpServer())
        .post(TASKS)
        .set('authorization', authorization)
        .send({ title: 'A task', dueAt: due });
    }

    const late = await request(app.getHttpServer()).get(`${TASKS}?due=overdue`).set('authorization', authorization);
    const coming = await request(app.getHttpServer()).get(`${TASKS}?due=upcoming`).set('authorization', authorization);
    const undated = await request(app.getHttpServer()).get(`${TASKS}?due=none`).set('authorization', authorization);

    expect((late.body as PageBody).total).toBe(1);
    expect((coming.body as PageBody).total).toBe(1);
    expect((undated.body as PageBody).total).toBe(1);
  });

  it('keeps the date the task is due in the row of the database', async () => {
    const created = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential())
      .send({ title: 'A task', dueAt: '2026-10-21T12:00:00.000Z' });

    const body = created.body as TaskBody;
    const rows = await dataSource.query<{ due_at: Date | null }[]>('SELECT due_at FROM tasks WHERE id = $1', [body.id]);

    expect(rows[0]?.due_at?.toISOString()).toBe('2026-10-21T12:00:00.000Z');
  });
});
