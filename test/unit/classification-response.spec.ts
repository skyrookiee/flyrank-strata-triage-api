import type { ClassificationAttempt } from '../../src/capabilities/ai-triage/attempts/attempt-store';
import { classificationFailure } from '../../src/capabilities/task-management/classification-failure';
import { retryAfterSeconds } from '../../src/capabilities/service-runtime/limits/retry-after';
import {
  toClassificationHistoryResponse,
  toClassificationResponse,
} from '../../src/capabilities/task-management/classification-response';

const CREATED_AT = new Date('2026-10-25T09:14:02.771Z');

function anAttempt(overrides: Partial<ClassificationAttempt> = {}): ClassificationAttempt {
  return {
    id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
    taskId: '2a1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    status: 'success',
    category: 'bug',
    priority: 'high',
    confidence: 0.94,
    reason: 'The cart totals endpoint dereferences a null total.',
    suggestedLabels: ['payments', 'regression'],
    failureReason: null,
    model: 'a-test-model',
    promptVersion: 'a-test-prompt-version',
    providerRequestId: 'req-1234',
    inputTokens: 812,
    outputTokens: 64,
    durationMs: 1420,
    repairCount: 0,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

describe('the classification representation', () => {
  it('carries exactly the fifteen members the contract names', () => {
    const response = toClassificationResponse(anAttempt());

    expect(Object.keys(response).sort()).toEqual([
      'category',
      'confidence',
      'createdAt',
      'durationMs',
      'failureReason',
      'id',
      'inputTokens',
      'model',
      'outputTokens',
      'priority',
      'promptVersion',
      'reason',
      'repairCount',
      'status',
      'suggestedLabels',
    ]);
  });

  it('carries the result of a successful attempt', () => {
    const response = toClassificationResponse(anAttempt());

    expect(response.status).toBe('success');
    expect(response.category).toBe('bug');
    expect(response.priority).toBe('high');
    expect(response.confidence).toBe(0.94);
    expect(response.reason).toBe('The cart totals endpoint dereferences a null total.');
    expect(response.suggestedLabels).toEqual(['payments', 'regression']);
    expect(response.failureReason).toBeNull();
    expect(response.repairCount).toBe(0);
  });

  it('carries a repaired attempt as a repair of one', () => {
    const response = toClassificationResponse(anAttempt({ status: 'repaired', repairCount: 1 }));

    expect(response.status).toBe('repaired');
    expect(response.repairCount).toBe(1);
  });

  it('carries a failed attempt with its class and without a result', () => {
    const response = toClassificationResponse(
      anAttempt({
        status: 'failed',
        category: null,
        priority: null,
        confidence: null,
        reason: null,
        suggestedLabels: [],
        failureReason: 'timeout',
        inputTokens: null,
        outputTokens: null,
      }),
    );

    expect(response.status).toBe('failed');
    expect(response.failureReason).toBe('timeout');
    expect(response.category).toBeNull();
    expect(response.priority).toBeNull();
    expect(response.confidence).toBeNull();
    expect(response.reason).toBeNull();
    expect(response.suggestedLabels).toEqual([]);
    expect(response.durationMs).toBe(1420);
  });

  it('carries a measurement that was never taken as null rather than zero', () => {
    const response = toClassificationResponse(anAttempt({ inputTokens: null, outputTokens: null }));

    expect(response.inputTokens).toBeNull();
    expect(response.outputTokens).toBeNull();
  });

  it('carries the creation moment as a moment rather than a date', () => {
    expect(toClassificationResponse(anAttempt()).createdAt).toBe('2026-10-25T09:14:02.771Z');
  });

  it('carries no member that could disclose the owner', () => {
    const response = toClassificationResponse(anAttempt());

    expect(Object.keys(response)).not.toContain('ownerId');
    expect(Object.keys(response)).not.toContain('taskId');
  });
});

describe('the classification history representation', () => {
  it('carries the attempts and the number of them', () => {
    const history = toClassificationHistoryResponse([
      anAttempt({ id: 'first' }),
      anAttempt({ id: 'second' }),
      anAttempt({ id: 'third' }),
    ]);

    expect(history.total).toBe(3);
    expect(history.items.map((item) => item.id)).toEqual(['first', 'second', 'third']);
  });

  it('carries an empty history with a total of none', () => {
    const history = toClassificationHistoryResponse([]);

    expect(history.total).toBe(0);
    expect(history.items).toEqual([]);
  });
});

describe('the classification failure', () => {
  it('maps a timeout onto the provider timeout', () => {
    const failure = classificationFailure('timeout');

    expect(failure.status).toBe(504);
    expect(failure.code).toBe('ai_provider_timeout');
  });

  it('maps an unavailability, a throttle and a rejected credential onto the provider being unavailable', () => {
    for (const failureClass of ['unavailable', 'throttled', 'credential_rejected'] as const) {
      const failure = classificationFailure(failureClass);

      expect(failure.status).toBe(503);
      expect(failure.code).toBe('ai_provider_unavailable');
    }
  });

  it('maps an answer that could not be validated onto the invalid output', () => {
    const failure = classificationFailure('invalid_output');

    expect(failure.status).toBe(422);
    expect(failure.code).toBe('ai_invalid_output');
  });

  it('carries a wait on a throttle and on no other failure', () => {
    expect(classificationFailure('throttled', 4000).retryAfterSeconds).toBe(4);
    expect(classificationFailure('timeout').retryAfterSeconds).toBeUndefined();
    expect(classificationFailure('unavailable').retryAfterSeconds).toBeUndefined();
    expect(classificationFailure('credential_rejected').retryAfterSeconds).toBeUndefined();
    expect(classificationFailure('invalid_output').retryAfterSeconds).toBeUndefined();
  });

  it('renders a wait in whole seconds, rounded up and never below one', () => {
    expect(retryAfterSeconds(1)).toBe(1);
    expect(retryAfterSeconds(999)).toBe(1);
    expect(retryAfterSeconds(1000)).toBe(1);
    expect(retryAfterSeconds(1001)).toBe(2);
    expect(retryAfterSeconds(4500)).toBe(5);
  });

  it('renders a wait that was never given as one second', () => {
    expect(retryAfterSeconds(undefined)).toBe(1);
  });
});
