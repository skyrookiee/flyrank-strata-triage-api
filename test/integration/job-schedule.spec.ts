import { buildJobFixture, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the schedule the report is fired from', () => {
  let fixture: JobFixture;
  let caseNumber = 0;

  beforeAll(async () => {
    fixture = await buildJobFixture();
  });

  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fixture.dataSource.destroy();
  });

  async function owner(): Promise<string> {
    caseNumber += 1;

    return fixture.account(`job-schedule-${caseNumber}@example.com`);
  }

  async function nextFireAt(scheduleId: string): Promise<Date> {
    const rows = await fixture.dataSource.query<{ next_fire_at: Date }[]>(
      'SELECT next_fire_at FROM job_schedules WHERE id = $1',
      [scheduleId],
    );

    return (rows[0] as { next_fire_at: Date }).next_fire_at;
  }

  it('fires a schedule whose time has come, and records the fire', async () => {
    await fixture.drain();

    const account = await owner();
    const due = new Date(Date.now() - 1000);
    const scheduleId = await fixture.schedule(account, 1440, due);

    const worker = fixture.workerWith({ pollIntervalMs: 10 });

    worker.onModuleInit();

    try {
      await waitFor(async () => (await fixture.schedules.firesOf(scheduleId)).length === 1);
    } finally {
      worker.onModuleDestroy();
    }

    const fire = (await fixture.schedules.firesOf(scheduleId))[0];

    expect(fire?.jobId).not.toBeNull();

    const job = await fixture.jobs.findById(account, fire?.jobId ?? '');

    expect(job?.name).toBe('report');
    expect(job?.payload).toEqual({ kind: 'usage', force: false });
    expect(await nextFireAt(scheduleId)).toEqual(new Date(due.getTime() + 1440 * 60 * 1000));
  });

  it('catches up a fire missed while the service was down, and says it was late', async () => {
    await fixture.drain();

    const account = await owner();
    const due = new Date(Date.now() - 60 * 60 * 1000);
    const scheduleId = await fixture.schedule(account, 1440, due);

    const worker = fixture.workerWith({ pollIntervalMs: 10 });

    worker.onModuleInit();

    try {
      await waitFor(async () => (await fixture.schedules.firesOf(scheduleId)).length === 1);
    } finally {
      worker.onModuleDestroy();
    }

    const fire = (await fixture.schedules.firesOf(scheduleId))[0];

    expect(fire?.late).toBe(true);
    expect(fire?.dueAt).toEqual(due);
    expect(fire?.jobId).not.toBeNull();
  });

  it('does not fire a schedule whose time has not come', async () => {
    await fixture.drain();

    const account = await owner();
    const scheduleId = await fixture.schedule(account, 1440, new Date(Date.now() + 60 * 60 * 1000));

    const worker = fixture.workerWith({ pollIntervalMs: 10 });

    worker.onModuleInit();

    try {
      await new Promise((resolve) => setTimeout(resolve, 200));
    } finally {
      worker.onModuleDestroy();
    }

    expect(await fixture.schedules.firesOf(scheduleId)).toEqual([]);
  });

  it('fires a schedule once, even when two workers look at the same time', async () => {
    await fixture.drain();

    const account = await owner();
    const scheduleId = await fixture.schedule(account, 1440, new Date(Date.now() - 1000));

    const first = fixture.workerWith({ pollIntervalMs: 10 });
    const second = fixture.workerWith({ pollIntervalMs: 10 });

    first.onModuleInit();
    second.onModuleInit();

    try {
      await waitFor(async () => (await fixture.schedules.firesOf(scheduleId)).length === 1);
      await new Promise((resolve) => setTimeout(resolve, 200));
    } finally {
      first.onModuleDestroy();
      second.onModuleDestroy();
    }

    expect(await fixture.schedules.firesOf(scheduleId)).toHaveLength(1);
  });
});
