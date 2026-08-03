import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';
import { ScheduleRepository } from '../../src/capabilities/task-management/jobs/schedule.repository';
import { ReportRepository } from '../../src/capabilities/task-management/reporting/report.repository';
import type { DataSource } from 'typeorm';

const REPORT_ROW = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  owner_id: '11111111-2222-3333-4444-555555555555',
  kind: 'usage',
  day: '2026-10-20',
  period_from: new Date('2026-09-20T00:00:00.000Z'),
  period_to: new Date('2026-10-21T00:00:00.000Z'),
  params_hash: 'a1b2c3d4',
  forced: false,
  file_path: '/tmp/a-report.pdf',
  byte_size: 4096,
  state: 'ready',
  created_at: new Date('2026-10-20T12:00:00.000Z'),
};

const SCHEDULE_ROW = {
  cron: null,
  deliver: 'none',
  id: '7c3d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
  owner_id: '11111111-2222-3333-4444-555555555555',
  name: 'report',
  interval_minutes: 1440,
  next_fire_at: new Date('2026-10-21T12:00:00.000Z'),
  created_at: new Date('2026-10-20T12:00:00.000Z'),
};

function aDataSource(answers: readonly unknown[]): { readonly dataSource: DataSource; readonly query: jest.Mock } {
  const query = jest.fn();

  for (const answer of answers) {
    query.mockResolvedValueOnce(answer);
  }

  return { dataSource: { query } as unknown as DataSource, query };
}

describe('the repository of the reports', () => {
  it('reads a page of the reports of the account', async () => {
    const { dataSource, query } = aDataSource([[REPORT_ROW], [{ total: '1' }]]);
    const page = await new ReportRepository(dataSource).list('11111111-2222-3333-4444-555555555555', {
      kind: null,
      page: 1,
      pageSize: 20,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe(REPORT_ROW.id);
    expect(page.total).toBe(1);
    expect(page.totalPages).toBe(1);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('removes the report of the account', async () => {
    const { dataSource } = aDataSource([[[{ id: REPORT_ROW.id }], 1]]);

    expect(await new ReportRepository(dataSource).remove('an-owner', REPORT_ROW.id)).toBe(true);
  });

  it('removes no report that is not there', async () => {
    const { dataSource } = aDataSource([[[], 0]]);

    expect(await new ReportRepository(dataSource).remove('an-owner', REPORT_ROW.id)).toBe(false);
  });

  it('finds the reports whose moment of expiry has passed', async () => {
    const { dataSource } = aDataSource([[REPORT_ROW]]);

    const expired = await new ReportRepository(dataSource).findExpired(new Date('2026-10-22T00:00:00.000Z'));

    expect(expired).toHaveLength(1);
    expect(expired[0]?.id).toBe(REPORT_ROW.id);
  });

  it('marks a report as expired', async () => {
    const { dataSource, query } = aDataSource([]);

    await new ReportRepository(dataSource).markExpired(REPORT_ROW.id);

    expect(String(query.mock.calls[0]?.[0])).toContain("state = 'expired'");
  });

  it('names the reports the service holds', async () => {
    const { dataSource } = aDataSource([[{ id: REPORT_ROW.id }]]);

    expect(await new ReportRepository(dataSource).allIds()).toEqual([REPORT_ROW.id]);
  });
});

describe('the repository of the work', () => {
  it('reads a page of the work of the account and the steps of that page', async () => {
    const job = {
      id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
      owner_id: '11111111-2222-3333-4444-555555555555',
      name: 'report',
      payload: { kind: 'usage', force: false },
      state: 'done',
      attempts: 1,
      max_attempts: 3,
      available_at: new Date('2026-10-20T12:00:00.000Z'),
      result: { reportId: REPORT_ROW.id },
      failure_reason: null,
      created_at: new Date('2026-10-20T12:00:00.000Z'),
      started_at: new Date('2026-10-20T12:00:01.000Z'),
      completed_at: new Date('2026-10-20T12:00:03.000Z'),
    };
    const step = {
      job_id: job.id,
      position: 1,
      name: 'read',
      state: 'done',
      output: {},
      failure_reason: null,
      started_at: new Date('2026-10-20T12:00:01.000Z'),
      finished_at: new Date('2026-10-20T12:00:02.000Z'),
    };
    const { dataSource } = aDataSource([[job], [{ total: '1' }], [step]]);

    const page = await new JobRepository(dataSource).list('11111111-2222-3333-4444-555555555555', {
      state: null,
      page: 1,
      pageSize: 20,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe(job.id);
    expect(page.items[0]?.steps).toHaveLength(1);
    expect(page.items[0]?.steps[0]?.name).toBe('read');
  });
});

describe('the repository of the schedules', () => {
  it('makes a schedule whose first fire is a whole interval away', async () => {
    const { dataSource, query } = aDataSource([[SCHEDULE_ROW]]);
    const schedule = await new ScheduleRepository(dataSource, {} as never).create(
      '11111111-2222-3333-4444-555555555555',
      'report',
      1440,
    );

    expect(schedule.id).toBe(SCHEDULE_ROW.id);
    expect(schedule.intervalMinutes).toBe(1440);
    expect(String(query.mock.calls[0]?.[0])).toContain('cron, deliver, next_fire_at');
    expect(query.mock.calls[0]?.[1]).toEqual([SCHEDULE_ROW.owner_id, 'report', 1440, null, 'none', expect.any(Date)]);
  });

  it('reads the schedules of the account', async () => {
    const { dataSource } = aDataSource([[SCHEDULE_ROW]]);
    const schedules = await new ScheduleRepository(dataSource, {} as never).list(
      '11111111-2222-3333-4444-555555555555',
    );

    expect(schedules).toHaveLength(1);
    expect(schedules[0]?.name).toBe('report');
  });

  it('reads one schedule of the account', async () => {
    const { dataSource } = aDataSource([[SCHEDULE_ROW]]);
    const schedule = await new ScheduleRepository(dataSource, {} as never).findById(
      '11111111-2222-3333-4444-555555555555',
      SCHEDULE_ROW.id,
    );

    expect(schedule?.id).toBe(SCHEDULE_ROW.id);
  });

  it('finds no schedule that is not there', async () => {
    const { dataSource } = aDataSource([[]]);
    const schedule = await new ScheduleRepository(dataSource, {} as never).findById(
      '11111111-2222-3333-4444-555555555555',
      SCHEDULE_ROW.id,
    );

    expect(schedule).toBeNull();
  });

  it('removes the schedule of the account', async () => {
    const { dataSource } = aDataSource([[[{ id: SCHEDULE_ROW.id }], 1]]);

    expect(
      await new ScheduleRepository(dataSource, {} as never).remove(
        '11111111-2222-3333-4444-555555555555',
        SCHEDULE_ROW.id,
      ),
    ).toBe(true);
  });

  it('removes no schedule that is not there', async () => {
    const { dataSource } = aDataSource([[[], 0]]);

    expect(
      await new ScheduleRepository(dataSource, {} as never).remove(
        '11111111-2222-3333-4444-555555555555',
        SCHEDULE_ROW.id,
      ),
    ).toBe(false);
  });
});
