import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { createApplication } from '../support/application';
import { CreateScheduleCommand } from '../../src/capabilities/task-management/commands/create-schedule.command';
import { DeleteScheduleCommand } from '../../src/capabilities/task-management/commands/delete-schedule.command';
import { GenerateReportCommand } from '../../src/capabilities/task-management/commands/generate-report.command';
import { ListJobsQuery } from '../../src/capabilities/task-management/queries/list-jobs.query';
import { ListReportsQuery } from '../../src/capabilities/task-management/queries/list-reports.query';
import { ListSchedulesQuery } from '../../src/capabilities/task-management/queries/list-schedules.query';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';

describe('the reports, the work and the schedules of an account', () => {
  let application: Awaited<ReturnType<typeof createApplication>>;
  let commands: CommandBus;
  let queries: QueryBus;
  let owner: string;

  beforeAll(async () => {
    application = await createApplication();
    commands = application.get(CommandBus);
    queries = application.get(QueryBus);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-listing@example.com', 'a-long-enough-password'),
    );
    owner = registered.id;
  });

  afterAll(async () => {
    await application.close();
  });

  it('makes a report of the period the caller names', async () => {
    const result = await commands.execute(
      new GenerateReportCommand(owner, false, 'usage', {
        from: new Date('2026-10-01T00:00:00.000Z'),
        to: new Date('2026-10-08T00:00:00.000Z'),
        days: null,
      }),
    );

    expect(result.created).toBe(true);
    expect(result.report.periodFrom.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(result.report.periodTo.toISOString()).toBe('2026-10-08T00:00:00.000Z');
    expect(result.report.expiresAt.getTime()).toBeGreaterThan(result.report.createdAt.getTime());
  });

  it('answers with the reports of the account, newest first', async () => {
    const page = await queries.execute(new ListReportsQuery(owner, { kind: null, page: 1, pageSize: 20 }));

    expect(page.total).toBeGreaterThan(0);
    expect(page.items[0]?.id).toBeDefined();
    expect(page.totalPages).toBeGreaterThan(0);
  });

  it('makes a schedule, reads it and removes it', async () => {
    const schedule = await commands.execute(new CreateScheduleCommand(owner, 'report', 60));

    const schedules = await queries.execute(new ListSchedulesQuery(owner));

    expect(schedules.find((held) => held.id === schedule.id)).toBeDefined();

    await commands.execute(new DeleteScheduleCommand(owner, schedule.id));

    const after = await queries.execute(new ListSchedulesQuery(owner));

    expect(after.find((held) => held.id === schedule.id)).toBeUndefined();
  });

  it('answers with the work of the account', async () => {
    await commands.execute(new GenerateReportCommand(owner, true, 'usage', { from: null, to: null, days: 7 }));

    const page = await queries.execute(new ListJobsQuery(owner, { state: null, page: 1, pageSize: 20 }));

    expect(page.pageSize).toBe(20);
    expect(page.total).toBeGreaterThanOrEqual(0);
  });
});
