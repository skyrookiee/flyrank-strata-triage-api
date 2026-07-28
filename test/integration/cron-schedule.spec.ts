import { buildJobFixture, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the schedule that names a clock', () => {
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

    return fixture.account(`cron-schedule-${caseNumber}@example.com`);
  }

  it('fires at the next moment of the clock, and again at the moment after it', async () => {
    await fixture.drain();

    const account = await owner();
    const schedule = await fixture.schedules.create(account, 'report', null, '0 8 * * 1');

    expect(schedule.cron).toBe('0 8 * * 1');
    expect(schedule.intervalMinutes).toBeNull();
    expect(schedule.nextFireAt.getUTCDay()).toBe(1);
    expect(schedule.nextFireAt.getUTCHours()).toBe(8);

    await fixture.dataSource.query(
      "UPDATE job_schedules SET next_fire_at = now() - interval '1 second' WHERE id = $1",
      [schedule.id],
    );

    const worker = fixture.workerWith({ pollIntervalMs: 10 });

    worker.onModuleInit();

    try {
      await waitFor(async () => (await fixture.schedules.firesOf(schedule.id)).length === 1);
    } finally {
      worker.onModuleDestroy();
    }

    const rows = await fixture.dataSource.query<{ next_fire_at: Date }[]>(
      'SELECT next_fire_at FROM job_schedules WHERE id = $1',
      [schedule.id],
    );
    const next = (rows[0] as { next_fire_at: Date }).next_fire_at;

    expect(next.getUTCDay()).toBe(1);
    expect(next.getUTCHours()).toBe(8);
    expect(next.getTime()).toBeGreaterThan(Date.now());
  });
});
