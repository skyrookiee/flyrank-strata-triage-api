import { toJob, toJobStep } from '../../src/capabilities/task-management/jobs/job-mapping';
import type { JobRow } from '../../src/capabilities/task-management/jobs/job-mapping';

const ROW: JobRow = {
  id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  owner_id: '11111111-2222-3333-4444-555555555555',
  name: 'report',
  payload: { kind: 'usage', force: false },
  state: 'pending',
  attempts: 0,
  max_attempts: 3,
  available_at: new Date('2026-10-20T12:00:00.000Z'),
  result: null,
  failure_reason: null,
  created_at: new Date('2026-10-20T12:00:00.000Z'),
  started_at: null,
  completed_at: null,
};

describe('the row of a job', () => {
  it('is read as a job of the account', () => {
    const job = toJob(ROW);

    expect(job.id).toBe(ROW.id);
    expect(job.ownerId).toBe(ROW.owner_id);
    expect(job.name).toBe('report');
    expect(job.state).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(job.startedAt).toBeNull();
    expect(job.completedAt).toBeNull();
    expect(job.steps).toEqual([]);
  });

  it('keeps what the work was asked to do', () => {
    expect(toJob(ROW).payload).toEqual({ kind: 'usage', force: false });
    expect(toJob({ ...ROW, payload: { kind: 'operations', force: true } }).payload).toEqual({
      kind: 'operations',
      force: true,
    });
  });

  it('keeps the report the work draws and what to do with it', () => {
    expect(
      toJob({ ...ROW, payload: { kind: 'usage', force: false, reportId: 'a-report', deliver: 'email' } }).payload,
    ).toEqual({ kind: 'usage', force: false, reportId: 'a-report', deliver: 'email' });
  });

  it('refuses a payload it cannot read', () => {
    expect(toJob({ ...ROW, payload: null }).payload).toEqual({ kind: 'usage', force: false });
    expect(toJob({ ...ROW, payload: { kind: 'a-kind-that-is-not-known' } }).payload.kind).toBe('usage');
    expect(toJob({ ...ROW, payload: { reportId: 42 } }).payload.reportId).toBeUndefined();
    expect(toJob({ ...ROW, payload: { deliver: 'carrier-pigeon' } }).payload.deliver).toBeUndefined();
  });

  it('reads the outcome of the work', () => {
    expect(toJob({ ...ROW, result: { reportId: 'a-report' } }).result).toEqual({ reportId: 'a-report' });
    expect(toJob({ ...ROW, result: { reportId: 42 } }).result).toBeNull();
    expect(toJob({ ...ROW, result: 'a result' }).result).toBeNull();
  });

  it('reads the step of the work', () => {
    const step = toJobStep({
      position: 1,
      name: 'draw',
      state: 'done',
      output: { reportId: 'a-report' },
      failure_reason: null,
      started_at: new Date('2026-10-20T12:00:00.000Z'),
      finished_at: new Date('2026-10-20T12:00:01.000Z'),
    });

    expect(step.position).toBe(1);
    expect(step.name).toBe('draw');
    expect(step.state).toBe('done');
    expect(step.output).toEqual({ reportId: 'a-report' });
    expect(step.failureReason).toBeNull();
  });

  it('reads a step that is still running and a step that failed', () => {
    expect(toJobStep({ ...A_STEP, state: 'running' }).state).toBe('running');
    expect(toJobStep({ ...A_STEP, state: 'failed' }).state).toBe('failed');
    expect(toJobStep({ ...A_STEP, state: 'a state that is not known' }).state).toBe('running');
  });
});

const A_STEP = {
  position: 1,
  name: 'draw',
  state: 'done',
  output: null,
  failure_reason: null,
  started_at: new Date('2026-10-20T12:00:00.000Z'),
  finished_at: null,
};
