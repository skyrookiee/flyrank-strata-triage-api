import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const TASKS = '/api/v1/tasks';

interface TaskBody {
  readonly id: string;
  readonly status: string;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  readonly archivedAt: string | null;
}

interface PageBody {
  readonly items: TaskBody[];
  readonly total: number;
}

interface ErrorBody {
  readonly code: string;
  readonly details: { field: string; message: string }[] | null;
}

const application = registerTaskApplication();

async function credentialOf(email: string): Promise<string> {
  const { app } = application();
  const commandBus = app.get(CommandBus);
  const tokens = app.get(TokenService);

  const registered = await commandBus.execute(new RegisterAccountCommand(email, PASSWORD));
  const token = tokens.issue({ id: registered.id, email });

  return `Bearer ${token.accessToken}`;
}

function fieldsOf(body: ErrorBody): string[] {
  return (body.details ?? []).map((detail) => detail.field).sort();
}

describe('the life of a task over HTTP', () => {
  it('keeps the date the task is due', async () => {
    const credential = await credentialOf('life-due@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task', dueAt: '2026-10-21T12:00:00.000Z' });

    expect(created.status).toBe(201);
    expect((created.body as TaskBody).dueAt).toBe('2026-10-21T12:00:00.000Z');
  });

  it('keeps no date when the caller names none', async () => {
    const credential = await credentialOf('life-no-due@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task' });

    expect((created.body as TaskBody).dueAt).toBeNull();
  });

  it('refuses a date that is not a moment', async () => {
    const credential = await credentialOf('life-bad-due@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task', dueAt: 'not-a-moment' });

    expect(created.status).toBe(400);
    expect(fieldsOf(created.body as ErrorBody)).toEqual(['dueAt']);
  });

  it('refuses a date that is not a string', async () => {
    const credential = await credentialOf('life-number-due@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task', dueAt: 42 });

    expect(created.status).toBe(400);
    expect(fieldsOf(created.body as ErrorBody)).toEqual(['dueAt']);
  });

  it('refuses a task that is made already put away', async () => {
    const credential = await credentialOf('life-archived-at-creation@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task', archived: true });

    expect(created.status).toBe(400);
    expect(fieldsOf(created.body as ErrorBody)).toEqual(['archived']);
  });

  it('puts the task away and takes it out again', async () => {
    const credential = await credentialOf('life-archived@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task' });
    const task = created.body as TaskBody;

    const away = await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ archived: true });

    expect(away.status).toBe(200);
    expect((away.body as TaskBody).archivedAt).not.toBeNull();

    const back = await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ archived: false });

    expect((back.body as TaskBody).archivedAt).toBeNull();
  });

  it('refuses a putting away that is neither true nor false', async () => {
    const credential = await credentialOf('life-bad-archived@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task' });
    const task = created.body as TaskBody;

    const amended = await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ archived: 'yes' });

    expect(amended.status).toBe(400);
    expect(fieldsOf(amended.body as ErrorBody)).toEqual(['archived']);
  });

  it('keeps the moment the task was finished', async () => {
    const credential = await credentialOf('life-completed@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task' });
    const task = created.body as TaskBody;

    const done = await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ status: 'done' });

    expect((done.body as TaskBody).completedAt).not.toBeNull();

    const opened = await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ status: 'open' });

    expect((opened.body as TaskBody).completedAt).toBeNull();
  });

  it('reads the tasks that are late, the tasks that are coming and the tasks with no date', async () => {
    const credential = await credentialOf('life-filter@example.com');

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    for (const dueAt of [yesterday, tomorrow, null]) {
      await request(application().app.getHttpServer())
        .post(TASKS)
        .set('authorization', credential)
        .send({ title: 'A task', dueAt });
    }

    const late = await request(application().app.getHttpServer())
      .get(`${TASKS}?due=overdue`)
      .set('authorization', credential);
    const coming = await request(application().app.getHttpServer())
      .get(`${TASKS}?due=upcoming`)
      .set('authorization', credential);
    const undated = await request(application().app.getHttpServer())
      .get(`${TASKS}?due=none`)
      .set('authorization', credential);

    expect((late.body as PageBody).total).toBe(1);
    expect((coming.body as PageBody).total).toBe(1);
    expect((undated.body as PageBody).total).toBe(1);
  });

  it('keeps a task that is put away out of the listing of the tasks in hand', async () => {
    const credential = await credentialOf('life-hidden@example.com');

    const created = await request(application().app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task' });
    const task = created.body as TaskBody;

    await request(application().app.getHttpServer())
      .patch(`${TASKS}/${task.id}`)
      .set('authorization', credential)
      .send({ archived: true });

    const inHand = await request(application().app.getHttpServer()).get(TASKS).set('authorization', credential);
    const away = await request(application().app.getHttpServer())
      .get(`${TASKS}?archived=true`)
      .set('authorization', credential);

    expect((inHand.body as PageBody).total).toBe(0);
    expect((away.body as PageBody).total).toBe(1);
  });

  it('refuses a filter that says whether a task is put away and that it does not know', async () => {
    const credential = await credentialOf('life-bad-archived-filter@example.com');

    const listed = await request(application().app.getHttpServer())
      .get(`${TASKS}?archived=maybe`)
      .set('authorization', credential);

    expect(listed.status).toBe(400);
    expect(fieldsOf(listed.body as ErrorBody)).toEqual(['archived']);
  });

  it('refuses a filter that says when a task is due and that it does not know', async () => {
    const credential = await credentialOf('life-bad-filter@example.com');

    const listed = await request(application().app.getHttpServer())
      .get(`${TASKS}?due=late`)
      .set('authorization', credential);

    expect(listed.status).toBe(400);
    expect(fieldsOf(listed.body as ErrorBody)).toEqual(['due']);
  });
});
