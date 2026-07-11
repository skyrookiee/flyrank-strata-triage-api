import { buildJobFixture, FlakyRenderer } from '../support/job-worker';
import type { JobFixture } from '../support/job-worker';

describe('the steps of the work', () => {
  let fixture: JobFixture;
  let owner: string;

  beforeAll(async () => {
    fixture = await buildJobFixture();
    owner = await fixture.account('job-steps@example.com');
  });

  afterAll(async () => {
    await fixture.dataSource.destroy();
  });

  it('takes the report in three steps', async () => {
    await fixture.drain();

    const id = await fixture.admit(owner, 3);
    const worker = fixture.workerWith({});

    expect(await worker.runOnce()).toBe(true);

    const finished = await fixture.jobs.findById(owner, id);

    expect(finished?.state).toBe('done');
    expect(finished?.steps.map((step) => step.name)).toEqual(['read', 'draw', 'record']);
  });

  it('reads the activity once when the document could not be drawn', async () => {
    await fixture.drain();

    const id = await fixture.admit(owner, 3);
    const worker = fixture.workerWith({ backoffBaseMs: 1 }, new FlakyRenderer());

    expect(await worker.runOnce()).toBe(true);

    await fixture.makeDue(id);

    expect(await worker.runOnce()).toBe(true);

    const finished = await fixture.jobs.findById(owner, id);

    expect(finished?.state).toBe('done');
    expect(fixture.reads()).toBe(1);
  });
});
