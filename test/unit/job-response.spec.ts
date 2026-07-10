import { jobLocation, toJobResponse } from '../../src/capabilities/task-management/jobs/job-response';
import type { Job } from '../../src/capabilities/task-management/jobs/job';

describe('the job answer', () => {
  const job: Job = {
    id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
    ownerId: '0d2f6a1c-1111-2222-3333-444455556666',
    name: 'report',
    payload: { kind: 'usage', force: false },
    state: 'pending',
    attempts: 0,
    maxAttempts: 3,
    availableAt: new Date('2026-10-28T08:00:00.000Z'),
    result: null,
    failureReason: null,
    createdAt: new Date('2026-10-28T08:00:00.000Z'),
    startedAt: null,
    completedAt: null,
    steps: [],
  };

  it('names the work and where it stands', () => {
    const body = toJobResponse(job);

    expect(body.id).toBe(job.id);
    expect(body.status).toBe('pending');
    expect(body.kind).toBe('usage');
    expect(body.attempts).toBe(0);
    expect(body.createdAt).toBe('2026-10-28T08:00:00.000Z');
    expect(body.startedAt).toBeNull();
    expect(body.completedAt).toBeNull();
    expect(body.reportId).toBeNull();
    expect(body.failureReason).toBeNull();
  });

  it('carries the steps the work took', () => {
    const body = toJobResponse({
      ...job,
      state: 'done',
      attempts: 1,
      result: { reportId: 'a4c1e2d3-4444-5555-6666-777788889999' },
      startedAt: new Date('2026-10-28T08:00:01.000Z'),
      completedAt: new Date('2026-10-28T08:00:02.000Z'),
      steps: [
        {
          position: 1,
          name: 'draw',
          state: 'done',
          output: { reportId: 'a4c1e2d3-4444-5555-6666-777788889999' },
          failureReason: null,
          startedAt: new Date('2026-10-28T08:00:01.000Z'),
          finishedAt: new Date('2026-10-28T08:00:01.500Z'),
        },
      ],
    });

    expect(body.reportId).toBe('a4c1e2d3-4444-5555-6666-777788889999');
    expect(body.steps).toEqual([
      {
        position: 1,
        name: 'draw',
        state: 'done',
        failureReason: null,
        finishedAt: '2026-10-28T08:00:01.500Z',
      },
    ]);
  });

  it('names where the work is read', () => {
    expect(jobLocation(job.id)).toBe(`/api/v1/jobs/${job.id}`);
  });
});
