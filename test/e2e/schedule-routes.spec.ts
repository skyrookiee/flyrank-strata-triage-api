import request from 'supertest';
import { CommandBus } from '@nestjs/cqrs';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const SCHEDULES = '/api/v1/job-schedules';

interface ScheduleBody {
  readonly id: string;
  readonly name: string;
  readonly intervalMinutes: number;
  readonly nextFireAt: string;
}

interface ErrorBody {
  readonly code: string;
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

describe('the schedule routes', () => {
  it('makes a schedule and answers with it', async () => {
    const credential = await credentialOf('schedule-makes@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 1440 });

    expect(created.status).toBe(201);

    const body = created.body as ScheduleBody;

    expect(body.name).toBe('report');
    expect(body.intervalMinutes).toBe(1440);
    expect(new Date(body.nextFireAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('answers with the schedules of the account', async () => {
    const credential = await credentialOf('schedule-lists@example.com');

    await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 60 });

    const listed = await request(application().app.getHttpServer()).get(SCHEDULES).set('authorization', credential);

    expect(listed.status).toBe(200);

    const schedules = listed.body as readonly ScheduleBody[];

    expect(schedules.length).toBeGreaterThan(0);
    expect(schedules[0]?.name).toBe('report');
  });

  it('removes a schedule of the account', async () => {
    const credential = await credentialOf('schedule-removes@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 60 });
    const body = created.body as ScheduleBody;

    const removed = await request(application().app.getHttpServer())
      .delete(`${SCHEDULES}/${body.id}`)
      .set('authorization', credential);

    expect(removed.status).toBe(204);

    const listed = await request(application().app.getHttpServer()).get(SCHEDULES).set('authorization', credential);

    const schedules = listed.body as readonly ScheduleBody[];

    expect(schedules.find((schedule) => schedule.id === body.id)).toBeUndefined();
  });

  it('finds no schedule of another account', async () => {
    const credential = await credentialOf('schedule-owner@example.com');
    const other = await credentialOf('schedule-stranger@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 60 });
    const body = created.body as ScheduleBody;

    const listed = await request(application().app.getHttpServer()).get(SCHEDULES).set('authorization', other);

    const schedules = listed.body as readonly ScheduleBody[];

    expect(schedules.find((schedule) => schedule.id === body.id)).toBeUndefined();
  });

  it('answers with the fires of a schedule', async () => {
    const credential = await credentialOf('schedule-fires@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 60 });
    const body = created.body as ScheduleBody;

    const fires = await request(application().app.getHttpServer())
      .get(`${SCHEDULES}/${body.id}/fires`)
      .set('authorization', credential);

    expect(fires.status).toBe(200);
    expect(Array.isArray(fires.body)).toBe(true);
  });

  it('refuses a schedule that names an interval that is not one', async () => {
    const credential = await credentialOf('schedule-refuses@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', intervalMinutes: 0 });

    expect(created.status).toBe(400);
    expect((created.body as ErrorBody).code).toBe('validation_failed');
  });

  it('refuses a schedule without a credential', async () => {
    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .send({ name: 'report', intervalMinutes: 60 });

    expect(created.status).toBe(401);
  });
});
