import type { DataSource } from 'typeorm';
import { WorkflowRunRepository } from '../../src/capabilities/task-management/persistence/workflow-run.repository';

const RUN_ROW = {
  id: 'a0000000-0000-4000-8000-000000000001',
  owner_id: '0d2f6a1c-1111-2222-3333-444455556666',
  workflow_id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
  task_id: '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  state: 'pending',
  started_at: new Date('2026-10-01T00:00:00.000Z'),
  finished_at: null,
};

const STEP_ROW = {
  id: 'b0000000-0000-4000-8000-000000000002',
  run_id: RUN_ROW.id,
  position: 1,
  node_id: 'first',
  answer: 'YES',
  outcome: 'completed',
  failure_reason: null,
  elapsed_ms: 10,
  attempts: 1,
};

function aRepository(rows: readonly unknown[][]): { repository: WorkflowRunRepository; query: jest.Mock } {
  let call = 0;
  const query = jest.fn(() => Promise.resolve(rows[call++] ?? []));

  return { repository: new WorkflowRunRepository({ query } as unknown as DataSource), query };
}

describe('the workflow run repository', () => {
  it('admits a run as pending', async () => {
    const { repository, query } = aRepository([[RUN_ROW]]);

    const run = await repository.start(RUN_ROW.owner_id, RUN_ROW.workflow_id, RUN_ROW.task_id);

    expect(run.state).toBe('pending');
    expect(run.steps).toEqual([]);
    expect(query.mock.calls[0]?.[0]).toContain("'pending'");
  });

  it('writes a step with its position and answer', async () => {
    const { repository, query } = aRepository([[]]);

    await repository.recordStep(RUN_ROW.id, {
      position: 1,
      nodeId: 'first',
      answer: 'YES',
      outcome: 'completed',
      failureReason: null,
      elapsedMs: 10,
      attempts: 1,
    });

    expect(query.mock.calls[0]?.[1]).toEqual([RUN_ROW.id, 1, 'first', 'YES', 'completed', null, 10, 1]);
  });

  it('finishes a run and reads its steps back', async () => {
    const { repository } = aRepository([[{ ...RUN_ROW, state: 'completed' }], [STEP_ROW]]);

    const run = await repository.finish(RUN_ROW.id, 'completed');

    expect(run.state).toBe('completed');
    expect(run.steps).toHaveLength(1);
    expect(run.steps[0]?.nodeId).toBe('first');
  });

  it('reads a run by its identifier alone, or nothing', async () => {
    const found = aRepository([[RUN_ROW], [STEP_ROW]]);

    const run = await found.repository.findByIdOnly(RUN_ROW.id);

    expect(run?.state).toBe('pending');
    expect(run?.steps).toHaveLength(1);

    const missing = aRepository([[]]);

    expect(await missing.repository.findByIdOnly(RUN_ROW.id)).toBeNull();
  });

  it('claims a run that has not ended', async () => {
    const claimed = aRepository([[[{ id: RUN_ROW.id }], 1]]);
    expect(await claimed.repository.claim(RUN_ROW.id)).toBe(true);

    const alreadyRunning = aRepository([[[], 0]]);
    expect(await alreadyRunning.repository.claim(RUN_ROW.id)).toBe(false);
  });

  it('reads a run of the caller, or nothing for another account', async () => {
    const found = aRepository([[RUN_ROW], []]);
    const run = await found.repository.findById(RUN_ROW.owner_id, RUN_ROW.workflow_id, RUN_ROW.id);

    expect(run?.id).toBe(RUN_ROW.id);

    const missing = aRepository([[]]);
    expect(await missing.repository.findById(RUN_ROW.owner_id, RUN_ROW.workflow_id, RUN_ROW.id)).toBeNull();
  });
});
