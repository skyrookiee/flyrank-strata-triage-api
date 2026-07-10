import { backoffMs } from '../../src/capabilities/task-management/jobs/job-backoff';

describe('the wait between two attempts', () => {
  it('is the base wait after the first attempt', () => {
    expect(backoffMs(1, 1000, 60000)).toBe(1000);
  });

  it('doubles with every attempt', () => {
    expect(backoffMs(2, 1000, 60000)).toBe(2000);
    expect(backoffMs(3, 1000, 60000)).toBe(4000);
    expect(backoffMs(4, 1000, 60000)).toBe(8000);
  });

  it('stops at the ceiling however many attempts were made', () => {
    expect(backoffMs(10, 1000, 60000)).toBe(60000);
    expect(backoffMs(64, 1000, 60000)).toBe(60000);
  });

  it('is never longer than the ceiling and never shorter than the base wait', () => {
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      const wait = backoffMs(attempt, 1000, 60000);

      expect(wait).toBeGreaterThanOrEqual(1000);
      expect(wait).toBeLessThanOrEqual(60000);
    }
  });
});
