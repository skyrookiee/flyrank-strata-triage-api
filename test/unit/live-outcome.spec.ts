import { classifyLiveOutcome, LIVE_REPORT_MEMBERS, serialiseLiveReport } from '../live/live-report';
import type { LiveReport } from '../live/live-report';

describe('the live check outcome', () => {
  it('reads a success from a classification the service accepted', () => {
    const reading = classifyLiveOutcome({
      status: 200,
      code: null,
      failureReason: null,
      retryAfterSeconds: null,
    });

    expect(reading.outcome).toBe('success');
    expect(reading.diagnostics).toMatch(/accepted the request shape/);
  });

  it('reads an invalid output from the validation refusal', () => {
    const reading = classifyLiveOutcome({
      status: 422,
      code: 'ai_invalid_output',
      failureReason: 'invalid_output',
      retryAfterSeconds: null,
    });

    expect(reading.outcome).toBe('invalid_output');
    expect(reading.diagnostics).toMatch(/did not satisfy the closed schema/);
  });

  it('reads a rejected credential from the reason the attempt carries', () => {
    const reading = classifyLiveOutcome({
      status: 503,
      code: 'ai_provider_unavailable',
      failureReason: 'credential_rejected',
      retryAfterSeconds: null,
    });

    expect(reading.outcome).toBe('credential_rejected');
    expect(reading.diagnostics).toMatch(/OPENAI_API_KEY/);
  });

  it('reads an unreachable endpoint from the unavailability reason', () => {
    const reading = classifyLiveOutcome({
      status: 503,
      code: 'ai_provider_unavailable',
      failureReason: 'unavailable',
      retryAfterSeconds: null,
    });

    expect(reading.outcome).toBe('unreachable');
    expect(reading.diagnostics).toMatch(/OPENAI_BASE_URL/);
  });

  it('tells a throttled provider apart from an unreachable one', () => {
    const throttled = classifyLiveOutcome({
      status: 503,
      code: 'ai_provider_unavailable',
      failureReason: 'throttled',
      retryAfterSeconds: 30,
    });
    const unreachable = classifyLiveOutcome({
      status: 503,
      code: 'ai_provider_unavailable',
      failureReason: 'unavailable',
      retryAfterSeconds: null,
    });

    expect(throttled.outcome).toBe('unreachable');
    expect(throttled.diagnostics).not.toBe(unreachable.diagnostics);
    expect(throttled.diagnostics).toMatch(/throttled/);
  });

  it('reads a timeout from the budget refusal', () => {
    const reading = classifyLiveOutcome({
      status: 502,
      code: 'ai_provider_timeout',
      failureReason: 'timeout',
      retryAfterSeconds: null,
    });

    expect(reading.outcome).toBe('timeout');
    expect(reading.diagnostics).toMatch(/total budget/);
  });

  it('names a response that is not one of the provider failure classes', () => {
    const reading = classifyLiveOutcome({
      status: 500,
      code: 'internal_error',
      failureReason: null,
      retryAfterSeconds: null,
    });

    expect(reading.diagnostics).toMatch(/500 internal_error/);
    expect(reading.diagnostics).toMatch(/defect in the service/);
  });
});

describe('the live check report', () => {
  const report: LiveReport = {
    ranAt: '2026-01-01T00:00:00.000Z',
    model: 'a-model',
    promptVersion: 'a-prompt-version',
    outcome: 'success',
    diagnostics: 'The provider accepted the request shape and the answer validated.',
    classification: {
      category: 'bug',
      priority: 'high',
      confidence: 0.9,
      reason: 'A reason.',
      suggestedLabels: ['payments'],
      status: 'success',
    },
    attempt: {
      status: 'success',
      repairCount: 0,
      inputTokens: 100,
      outputTokens: 20,
      durationMs: 1500,
    },
    task: { id: 'a-task', category: 'bug', priority: 'high' },
  };

  it('carries exactly the documented members', () => {
    const written = JSON.parse(serialiseLiveReport(report)) as Record<string, unknown>;

    expect(Object.keys(written)).toEqual([...LIVE_REPORT_MEMBERS]);
  });

  it('carries no member that could hold a credential, a header or a provider body', () => {
    const forbidden = ['apiKey', 'authorization', 'bearer', 'token', 'secret', 'body', 'raw', 'answer', 'text'];

    for (const member of LIVE_REPORT_MEMBERS) {
      expect(forbidden).not.toContain(member.toLowerCase());
    }
  });

  it('keeps a marker that a derived member holds', () => {
    const marked: LiveReport = {
      ...report,
      classification: {
        ...(report.classification as NonNullable<LiveReport['classification']>),
        reason: 'MARKER-VALUE',
      },
    };

    expect(serialiseLiveReport(marked)).toContain('MARKER-VALUE');
  });

  it('writes a null member as null rather than leaving it out', () => {
    const empty: LiveReport = {
      ...report,
      classification: null,
      attempt: null,
      task: null,
      promptVersion: null,
    };

    const written = JSON.parse(serialiseLiveReport(empty)) as Record<string, unknown>;

    expect(written['classification']).toBeNull();
    expect(written['attempt']).toBeNull();
    expect(written['task']).toBeNull();
    expect(written['promptVersion']).toBeNull();
  });
});
