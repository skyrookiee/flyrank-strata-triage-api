import { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import type { DecisionRequest } from '../../src/capabilities/ai-triage/decision/decision-operation';
import type { DecisionOutcome } from '../../src/capabilities/ai-triage/decision/decision-outcome';
import { loadDecisionPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { AiDisabledError } from '../../src/capabilities/service-runtime/errors/service-error';
import { DeterministicProviderDouble, UnstubbedProviderError } from '../support/deterministic-provider-double';

const QUESTION = 'Is this a defect rather than a feature request?';
const TITLE = 'Checkout returns 500 on empty cart';
const DESCRIPTION = 'Reproduced on staging after the Friday payment deploy.';

class TestClock {
  private current = 0;

  constructor(private readonly step = 0) {}

  now(): number {
    const value = this.current;
    this.current += this.step;

    return value;
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

function configuration(
  capability: Partial<ServiceConfiguration['aiCapability']> = {},
  provider: Partial<ServiceConfiguration['aiProvider']> = {},
): ServiceConfiguration {
  return {
    process: {
      nodeEnv: 'test',
      port: 3000,
      logLevel: 'silent',
      shutdownGraceSeconds: 10,
    },
    database: {
      host: '127.0.0.1',
      port: 5432,
      name: 'strata',
      user: 'strata',
      password: 'a-database-password',
    },
    authentication: {
      jwtSecret: 'a-signing-secret-that-is-long-enough',
      jwtExpiresInSeconds: 900,
      refreshTokenExpiresInSeconds: 900,
      maxFailedAttempts: 5,
      failedAttemptWindowSeconds: 900,
    },
    aiProvider: {
      mode: 'remote',
      baseUrl: 'https://provider.example/v1',
      apiKey: 'a-provider-credential',
      model: 'a-model',
      reasoningEffort: 'medium',
      ...provider,
    },
    aiCapability: {
      enabled: true,
      maxOutputTokens: 4000,
      maxInputTokens: 8000,
      attemptTimeoutMs: 10_000,
      totalTimeoutMs: 20_000,
      maxRetries: 2,
      maxConcurrency: 4,
      rateLimitPerMinute: 20,
      ...capability,
    },
    transport: {
      maxRequestBodyBytes: 65_536,
      corsAllowedOrigins: [],
    },
    reporting: { storagePath: './.strata-reports', retentionDays: 90 },
    public: {
      baseUrl: 'http://localhost:3000',
    },

    mail: {
      enabled: false,
      host: '127.0.0.1',
      port: 1025,
      from: 'strata@example.com',
      secure: false,
    },

    jobs: {
      workerEnabled: true,
      maintenanceIntervalMs: 3_600_000,
      pollIntervalMs: 0,
      leaseSeconds: 60,
      maxAttempts: 3,
      backoffBaseMs: 1000,
      backoffMaxMs: 60000,
      maxConcurrency: 1,
    },
  };
}

interface Harness {
  readonly operation: DecisionOperation;
  readonly double: DeterministicProviderDouble;
  readonly clock: TestClock;
}

function aHarness(
  capability: Partial<ServiceConfiguration['aiCapability']> = {},
  provider: Partial<ServiceConfiguration['aiProvider']> = {},
  stepMs = 0,
): Harness {
  const double = new DeterministicProviderDouble();
  const clock = new TestClock(stepMs);
  const operation = new DecisionOperation(
    double,
    loadDecisionPromptAsset(),
    toAiSettings(configuration(capability, provider)),
    () => clock.now(),
  );

  return { operation, double, clock };
}

function aRequest(overrides: Partial<DecisionRequest> = {}): DecisionRequest {
  return {
    question: QUESTION,
    title: TITLE,
    description: DESCRIPTION,
    ...overrides,
  };
}

function aSuccess(outcome: DecisionOutcome): Extract<DecisionOutcome, { status: 'success' }> {
  if (outcome.status !== 'success') {
    throw new Error(`the work failed with ${outcome.failureClass}`);
  }

  return outcome;
}

function aFailure(outcome: DecisionOutcome): Extract<DecisionOutcome, { status: 'failed' }> {
  if (outcome.status !== 'failed') {
    throw new Error('the work succeeded');
  }

  return outcome;
}

describe('the decision operation', () => {
  it('produces the success outcome when the provider answers YES', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({
      text: 'YES',
      finishReason: 'stop',
      requestId: 'provider-request-1',
      usage: { inputTokens: 60, outputTokens: 2 },
    });

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('success');
    expect(aSuccess(outcome).decision).toBe('YES');
  });

  it('produces the success outcome when the provider answers NO', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'NO', usage: { inputTokens: 60, outputTokens: 2 } });

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('success');
    expect(aSuccess(outcome).decision).toBe('NO');
  });

  it('asks the provider exactly once', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'YES', usage: {} });

    await operation.decide(aRequest());

    expect(double.requests()).toHaveLength(1);
  });

  it('sends the node question and the subject text to the provider', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'YES', usage: {} });

    await operation.decide(aRequest());

    const request = double.requests()[0];

    expect(request?.userPrompt).toContain(QUESTION);
    expect(request?.userPrompt).toContain(TITLE);
    expect(request?.userPrompt).toContain(DESCRIPTION);
    expect(request?.userPrompt).not.toContain('{{question}}');
    expect(request?.userPrompt).not.toContain('{{title}}');
    expect(request?.userPrompt).not.toContain('{{description}}');
    expect(request?.kind).toBe('decision');
  });

  it('records the version of the prompt asset it used', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'YES', usage: {} });

    const outcome = await operation.decide(aRequest());

    expect(outcome.promptVersion).toBe('strata-decide-node.v1');
    expect(outcome.promptVersion).toMatch(/\.v\d+$/);
  });

  it('carries the token counts and the elapsed time of the answer', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({
      text: 'YES',
      usage: { inputTokens: 61, outputTokens: 3 },
    });

    const outcome = await operation.decide(aRequest());

    expect(outcome.inputTokens).toBe(61);
    expect(outcome.outputTokens).toBe(3);
    expect(outcome.durationMs).toBe(0);
    expect(outcome.model).toBe('a-model');
  });

  it('refuses an answer that is neither YES nor NO as invalid output', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'MAYBE', usage: {} });

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('failed');
    expect(aFailure(outcome).failureClass).toBe('invalid_output');
  });

  it('makes no second request when the answer is invalid', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'MAYBE', usage: {} });

    await operation.decide(aRequest());

    expect(double.requests()).toHaveLength(1);
  });

  it('refuses an answer that carries prose around the word', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'YES, because the cart returns null.', usage: {} });

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('failed');
    expect(aFailure(outcome).failureClass).toBe('invalid_output');
  });

  it('refuses to decide when the capability is disabled', async () => {
    const { operation, double } = aHarness({ enabled: false });

    await expect(operation.decide(aRequest())).rejects.toThrow(AiDisabledError);
    expect(double.requests()).toHaveLength(0);
  });

  it('reports a provider failure with the class the provider gave', async () => {
    const { operation, double } = aHarness();
    double.scriptThrottle(1500);

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('failed');
    expect(aFailure(outcome).failureClass).toBe('throttled');
    expect(aFailure(outcome).retryAfterMs).toBe(1500);
  });

  it('reports a refused credential as a provider failure rather than as an authentication failure', async () => {
    const { operation, double } = aHarness();
    double.scriptRejectedCredential();

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('failed');
    expect(aFailure(outcome).failureClass).toBe('credential_rejected');
  });

  it('never begins a request it cannot finish inside the budget', async () => {
    const { operation, double } = aHarness({ totalTimeoutMs: 100 }, {}, 200);
    double.scriptResult({ text: 'YES', usage: {} });

    const outcome = await operation.decide(aRequest());

    expect(outcome.status).toBe('failed');
    expect(aFailure(outcome).failureClass).toBe('timeout');
    expect(double.requests()).toHaveLength(0);
  });

  it('changes nothing about the subject it decided on', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: 'YES', usage: { inputTokens: 10, outputTokens: 1 } });

    const outcome = await operation.decide(aRequest());

    expect(Object.keys(outcome).sort()).toEqual(
      ['decision', 'durationMs', 'model', 'outputTokens', 'inputTokens', 'promptVersion', 'status'].sort(),
    );
  });

  it('does not swallow a failure that is not a provider failure', async () => {
    const { operation, double } = aHarness();

    await expect(operation.decide(aRequest())).rejects.toThrow(UnstubbedProviderError);
    expect(double.requests()).toHaveLength(1);
  });
});
