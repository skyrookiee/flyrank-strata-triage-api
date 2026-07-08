import { toDecisionResponse } from '../../src/capabilities/task-management/decision-response';
import type { DecisionRecord } from '../../src/capabilities/task-management/decision-response';

function aRecord(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    decision: 'YES',
    model: 'a-test-model',
    promptVersion: 'strata-decide-node.v1',
    inputTokens: 812,
    outputTokens: 2,
    durationMs: 1420,
    ...overrides,
  };
}

function aRecordWithoutMeasurements(): DecisionRecord {
  return {
    decision: 'YES',
    model: 'a-test-model',
    promptVersion: 'strata-decide-node.v1',
    durationMs: 1420,
  };
}

describe('the decision representation', () => {
  it('carries exactly the six members the contract names', () => {
    const response = toDecisionResponse(aRecord());

    expect(Object.keys(response).sort()).toEqual([
      'decision',
      'durationMs',
      'inputTokens',
      'model',
      'outputTokens',
      'promptVersion',
    ]);
  });

  it('carries the answer and the measurements of the request that produced it', () => {
    const response = toDecisionResponse(aRecord());

    expect(response.decision).toBe('YES');
    expect(response.model).toBe('a-test-model');
    expect(response.promptVersion).toBe('strata-decide-node.v1');
    expect(response.inputTokens).toBe(812);
    expect(response.outputTokens).toBe(2);
    expect(response.durationMs).toBe(1420);
  });

  it('carries the other of the two answers', () => {
    expect(toDecisionResponse(aRecord({ decision: 'NO' })).decision).toBe('NO');
  });

  it('carries a measurement that was never taken as null rather than zero', () => {
    const response = toDecisionResponse(aRecordWithoutMeasurements());

    expect(response.inputTokens).toBeNull();
    expect(response.outputTokens).toBeNull();
  });

  it('carries a measurement the provider reported as zero as zero', () => {
    const response = toDecisionResponse(aRecord({ inputTokens: 0, outputTokens: 0 }));

    expect(response.inputTokens).toBe(0);
    expect(response.outputTokens).toBe(0);
  });

  it('carries no member that could disclose the owner', () => {
    const response = toDecisionResponse(aRecord());

    expect(Object.keys(response)).not.toContain('ownerId');
    expect(Object.keys(response)).not.toContain('taskId');
  });
});
