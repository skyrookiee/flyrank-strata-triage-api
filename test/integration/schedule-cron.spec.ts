import type { DataSource } from 'typeorm';
import { CreateScheduleCommand } from '../../src/capabilities/task-management/commands/create-schedule.command';
import { CreateScheduleHandler } from '../../src/capabilities/task-management/commands/create-schedule.handler';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { ScheduleRepository } from '../../src/capabilities/task-management/jobs/schedule.repository';
import { validateScheduleRequest } from '../../src/capabilities/task-management/jobs/schedule-request';
import { toScheduleResponse } from '../../src/capabilities/task-management/jobs/schedule-response';
import { buildTestDataSource } from '../support/database';

describe('the schedule of the account', () => {
  let dataSource: DataSource;
  let schedules: ScheduleRepository;
  let create: CreateScheduleHandler;

  beforeAll(async () => {
    dataSource = await buildTestDataSource().initialize();
    schedules = new ScheduleRepository(dataSource, new JobRepository(dataSource));
    create = new CreateScheduleHandler(schedules);
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function anAccount(email: string): Promise<string> {
    const rows = await dataSource.query<{ id: string }[]>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id',
      [email, 'hash'],
    );

    return (rows[0] as { id: string }).id;
  }

  it('makes a schedule that names a clock, and says it in words', async () => {
    const owner = await anAccount('schedule-clock@example.com');
    const request = validateScheduleRequest({ name: 'report', cron: '0 8 * * 1' });

    const schedule = await create.execute(
      new CreateScheduleCommand(owner, request.name, request.intervalMinutes, request.cron),
    );

    expect(schedule.cron).toBe('0 8 * * 1');
    expect(schedule.intervalMinutes).toBeNull();
    expect(schedule.nextFireAt.getUTCDay()).toBe(1);
    expect(schedule.nextFireAt.getUTCHours()).toBe(8);
    expect(toScheduleResponse(schedule).nextFireInWords).toBe('every Monday at 08:00');
  });

  it('makes a schedule that names a number of minutes, and says it in words', async () => {
    const owner = await anAccount('schedule-minutes@example.com');
    const request = validateScheduleRequest({ name: 'report', intervalMinutes: 60 });

    const schedule = await create.execute(
      new CreateScheduleCommand(owner, request.name, request.intervalMinutes, request.cron),
    );

    expect(schedule.intervalMinutes).toBe(60);
    expect(schedule.cron).toBeNull();
    expect(toScheduleResponse(schedule).nextFireInWords).toBe('every 60 minutes');
  });

  it('says a clock it cannot put into words as it was written', async () => {
    const owner = await anAccount('schedule-unknown@example.com');
    const request = validateScheduleRequest({ name: 'report', cron: '0 0 1 * *' });

    const schedule = await create.execute(
      new CreateScheduleCommand(owner, request.name, request.intervalMinutes, request.cron),
    );

    expect(toScheduleResponse(schedule).nextFireInWords).toBe('0 0 1 * *');
  });

  it('refuses a schedule that names both a number of minutes and a clock', () => {
    expect(() => validateScheduleRequest({ name: 'report', intervalMinutes: 60, cron: '0 8 * * 1' })).toThrow();
  });

  it('refuses a schedule that names neither a number of minutes nor a clock', () => {
    expect(() => validateScheduleRequest({ name: 'report' })).toThrow();
  });

  it('refuses a clock it cannot read', () => {
    expect(() => validateScheduleRequest({ name: 'report', cron: 'every Monday' })).toThrow();
  });
});
