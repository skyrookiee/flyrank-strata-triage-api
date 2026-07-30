import { buildJobFixture, waitFor } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the report a schedule makes', () => {
  let fixture: JobFixture;
  let caseNumber = 0;

  beforeAll(async () => {
    fixture = await buildJobFixture();
  });

  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fixture.dataSource.destroy();
  });

  async function anAccount(): Promise<{ readonly id: string; readonly email: string }> {
    caseNumber += 1;
    const email = `schedule-delivery-${caseNumber}@example.com`;

    return { id: await fixture.account(email), email };
  }

  it('carries what to do with the report into the work it fires', async () => {
    await fixture.drain();

    const account = await anAccount();
    const schedule = await fixture.schedules.create(account.id, 'report', null, '0 8 * * 1', 'email');

    expect(schedule.deliver).toBe('email');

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

    const rows = await fixture.dataSource.query<{ payload: { deliver?: string } }[]>(
      'SELECT payload FROM background_jobs WHERE owner_id = $1',
      [account.id],
    );

    expect(rows[0]?.payload.deliver).toBe('email');
  });

  it('is sent to the account when the schedule says so', async () => {
    await fixture.drain();
    fixture.mailbox.empty();

    const account = await anAccount();
    const job = await fixture.jobs.enqueue(account.id, 'report', { kind: 'usage', force: true, deliver: 'email' }, 1);

    await fixture.makeDue(job.id);
    await fixture.worker.runOnce();

    await waitFor(() => fixture.mailbox.messages.some((message) => message.to === account.email));

    const message = fixture.mailbox.messages.find((entry) => entry.to === account.email);

    expect(message?.text).toContain('/api/v1/reports/');
    expect(message?.text).not.toContain('%PDF');
  });

  it('is not sent when the schedule says nothing about it', async () => {
    await fixture.drain();
    fixture.mailbox.empty();

    const account = await anAccount();
    const job = await fixture.jobs.enqueue(account.id, 'report', { kind: 'usage', force: true }, 1);

    await fixture.makeDue(job.id);
    await fixture.worker.runOnce();

    await waitFor(async () => {
      const rows = await fixture.dataSource.query<{ state: string }[]>(
        'SELECT state FROM background_jobs WHERE id = $1',
        [job.id],
      );

      return rows[0]?.state === 'done';
    });

    expect(fixture.mailbox.messages.some((message) => message.to === account.email)).toBe(false);
  });
});
