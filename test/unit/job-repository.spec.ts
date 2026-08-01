import type { DataSource } from 'typeorm';
import { JobRepository } from '../../src/capabilities/task-management/jobs/job.repository';

function aRepository(rows: unknown[][]): { repository: JobRepository; query: jest.Mock } {
  let call = 0;
  const query = jest.fn(() => Promise.resolve(rows[call++] ?? []));

  return { repository: new JobRepository({ query } as unknown as DataSource), query };
}

describe('the job repository counts', () => {
  it('counts the work that is waiting or running', async () => {
    const { repository } = aRepository([[{ depth: 4 }]]);

    expect(await repository.pendingCount()).toBe(4);
  });

  it('answers no depth when the database returned no row', async () => {
    const { repository } = aRepository([[]]);

    expect(await repository.pendingCount()).toBe(0);
  });

  it('counts the four states of the queue', async () => {
    const { repository } = aRepository([[{ pending: 1, running: 2, done: 3, failed: 4 }]]);

    expect(await repository.stateCounts()).toEqual({ pending: 1, running: 2, done: 3, failed: 4 });
  });

  it('answers zero for every state the database did not count', async () => {
    const { repository } = aRepository([[]]);

    expect(await repository.stateCounts()).toEqual({ pending: 0, running: 0, done: 0, failed: 0 });
  });
});
