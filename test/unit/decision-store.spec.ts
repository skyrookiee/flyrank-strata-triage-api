import { DecisionStore } from '../../src/capabilities/ai-triage/decision/decision-store';
import type { DecisionOutcome } from '../../src/capabilities/ai-triage/decision/decision-outcome';
import type { DataSource } from 'typeorm';

const ROW = {
  id: 'a0000000-0000-4000-8000-000000000001',
  owner_id: '0d2f6a1c-1111-2222-3333-444455556666',
  task_id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
  workflow_run_id: '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  node_id: 'first',
  prompt_version: 'a-version',
  model: 'a-model',
  decision: 'YES',
  status: 'success',
  input_tokens: 10,
  output_tokens: 1,
  duration_ms: 12,
  failure_reason: null,
  created_at: new Date('2026-10-01T00:00:00.000Z'),
};

function aSuccess(): DecisionOutcome {
  return {
    status: 'success',
    decision: 'YES',
    model: 'a-model',
    promptVersion: 'a-version',
    durationMs: 12,
    inputTokens: 10,
    outputTokens: 1,
  };
}

function aFailure(): DecisionOutcome {
  return {
    status: 'failed',
    failureClass: 'timeout',
    model: 'a-model',
    promptVersion: 'a-version',
    durationMs: 30,
  };
}

function aStore(rows: unknown[] = [ROW]): { store: DecisionStore; query: jest.Mock } {
  const query = jest.fn().mockResolvedValue(rows);

  return { store: new DecisionStore({ query } as unknown as DataSource), query };
}

const RECORD = {
  ownerId: ROW.owner_id,
  taskId: ROW.task_id,
  workflowRunId: ROW.workflow_run_id,
  nodeId: 'first',
  outcome: aSuccess(),
};

describe('the decision store', () => {
  it('writes an answered decision and returns the row it wrote', async () => {
    const { store, query } = aStore();

    const record = await store.record(RECORD);

    expect(record.id).toBe(ROW.id);
    expect(record.decision).toBe('YES');
    expect(record.status).toBe('success');
    expect(record.failureReason).toBeNull();
    expect(query.mock.calls[0]?.[1]).toContain('YES');
    expect(query.mock.calls[0]?.[1]).toContain('success');
  });

  it('writes a failed call with the reason and no decision', async () => {
    const { store, query } = aStore();
    const failed = { ...ROW, decision: null, status: 'failed', failure_reason: 'ai_provider_timeout' };
    query.mockResolvedValue([failed]);

    const record = await store.record({
      ...RECORD,
      outcome: aFailure(),
      failureReason: 'ai_provider_timeout',
    });

    expect(record.status).toBe('failed');
    expect(record.decision).toBeNull();
    expect(record.failureReason).toBe('ai_provider_timeout');
    expect(query.mock.calls[0]?.[1]).toContain(null);
  });

  it('falls back to a stable reason when a failure names none', async () => {
    const { store, query } = aStore();
    query.mockResolvedValue([{ ...ROW, decision: null, status: 'failed', failure_reason: 'ai_invalid_output' }]);

    await store.record({ ...RECORD, outcome: aFailure() });

    expect(query.mock.calls[0]?.[1]).toContain('ai_invalid_output');
  });

  it('refuses a write the database did not answer', async () => {
    const { store } = aStore([]);

    await expect(store.record(RECORD)).rejects.toThrow('no row');
  });

  it('reads the decisions of one run oldest first', async () => {
    const { store, query } = aStore([ROW]);

    const records = await store.ofRun('a-run');

    expect(records).toHaveLength(1);
    expect(records[0]?.nodeId).toBe('first');
    expect(query.mock.calls[0]?.[1]).toEqual(['a-run']);
  });
});
