import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { ClassificationRequest } from '../../src/capabilities/ai-triage/classification/classification-operation';
import { loadPromptAsset, readPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type {
  ProviderPort,
  ProviderRequest,
  ProviderResult,
} from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import {
  AiInvalidInputError,
  AiRequestTooLargeError,
} from '../../src/capabilities/service-runtime/errors/service-error';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { DeterministicProviderDouble, UnstubbedProviderError } from '../support/deterministic-provider-double';

const TITLE = 'Checkout returns 500 on empty cart';
const DESCRIPTION = 'Reproduced on staging after the Friday payment deploy.';

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.97,
  reason: 'The cart totals endpoint returns a null total for zero-item carts.',
  suggestedLabels: ['payments', 'regression'],
});

const INVALID_ANSWER = JSON.stringify({
  category: 'ui-polish',
  priority: 'high',
  confidence: 0.97,
  reason: 'The work is not a defect.',
  suggestedLabels: [],
});

const CATEGORY_FAILURE = '- category must be one of the permitted category values — "ui-polish"';

class TestClock {
  private current = 0;

  now(): number {
    return this.current;
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

class ClockAdvancingPort implements ProviderPort {
  constructor(
    private readonly inner: ProviderPort,
    private readonly advance: () => void,
  ) {}

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    this.advance();

    return this.inner.complete(request);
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
  readonly operation: ClassificationOperation;
  readonly double: DeterministicProviderDouble;
  readonly clock: TestClock;
}

function aHarness(
  capability: Partial<ServiceConfiguration['aiCapability']> = {},
  provider: Partial<ServiceConfiguration['aiProvider']> = {},
  advanceMs = 250,
): Harness {
  const double = new DeterministicProviderDouble();
  const clock = new TestClock();
  const port = new ClockAdvancingPort(double, () => clock.advance(advanceMs));
  const operation = new ClassificationOperation(
    port,
    loadPromptAsset(),
    toAiSettings(configuration(capability, provider)),
    () => clock.now(),
  );

  return { operation, double, clock };
}

function aRequest(overrides: Partial<ClassificationRequest> = {}): ClassificationRequest {
  return {
    title: TITLE,
    description: DESCRIPTION,
    permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    ...overrides,
  };
}

describe('the classification operation', () => {
  it('refuses a request that is over the input budget without asking the provider', async () => {
    const { operation } = aHarness({ maxInputTokens: 10 });

    await expect(operation.classify(aRequest())).rejects.toBeInstanceOf(AiRequestTooLargeError);
  });

  it('produces the success outcome from a valid first answer', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({
      text: VALID_ANSWER,
      finishReason: 'stop',
      requestId: 'provider-request-1',
      usage: { inputTokens: 120, outputTokens: 40 },
    });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('success');
    expect(outcome.repairCount).toBe(0);
  });

  it('carries the five result members of the classification', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('success');
    if (outcome.status === 'failed') {
      throw new Error('the work failed');
    }

    expect(outcome.result).toEqual({
      category: 'bug',
      priority: 'high',
      confidence: 0.97,
      reason: 'The cart totals endpoint returns a null total for zero-item carts.',
      suggestedLabels: ['payments', 'regression'],
    });
  });

  it('makes exactly one provider request for a valid first answer', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    expect(double.requests()).toHaveLength(1);
  });

  it('reports the model, the prompt version and the provider correlation identifier', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, requestId: 'provider-request-1', usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.model).toBe('a-model');
    expect(outcome.promptVersion).toBe(loadPromptAsset().version);
    expect(outcome.providerRequestId).toBe('provider-request-1');
  });

  it('sums the token counts over every request the attempt made', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: { inputTokens: 100, outputTokens: 30 } });
    double.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 140, outputTokens: 25 } });

    const outcome = await operation.classify(aRequest());

    expect(outcome.inputTokens).toBe(240);
    expect(outcome.outputTokens).toBe(55);
  });

  it('leaves the token counts absent rather than zero when no usage was reported', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect('inputTokens' in outcome).toBe(false);
    expect('outputTokens' in outcome).toBe(false);
  });

  it('measures the elapsed time from the first request to the outcome', async () => {
    const { operation, double } = aHarness({}, {}, 250);
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.durationMs).toBe(250);
  });

  it('sends the rendered prompt in the request and nothing else', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    const request = double.requests()[0]!;

    expect(request.systemPrompt).toBe(loadPromptAsset().systemPrompt);
    expect(request.userPrompt).toContain('title: ' + JSON.stringify(TITLE));
    expect(request.userPrompt).toContain('description: ' + JSON.stringify(DESCRIPTION));
    expect(request.model).toBe('a-model');
    expect(request.reasoningEffort).toBe('medium');
    expect(request.maxOutputTokens).toBe(4000);
    expect(request.kind).toBe('classification');
    expect(Object.keys(request).sort()).toEqual([
      'kind',
      'maxOutputTokens',
      'model',
      'reasoningEffort',
      'systemPrompt',
      'timeoutMs',
      'userPrompt',
    ]);
  });

  it('omits the reasoning effort from the request when it is not configured', async () => {
    const { operation, double } = aHarness({}, { reasoningEffort: undefined });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    expect(double.requests()[0]!.reasoningEffort).toBe('');
  });

  it('accepts a task with an empty description', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest({ description: '' }));

    expect(outcome.status).toBe('success');
    expect(double.requests()[0]!.userPrompt).toContain('description: ');
  });

  it('bounds the request by the smaller of the attempt timeout and the budget left', async () => {
    const { operation, double } = aHarness({ attemptTimeoutMs: 10_000, totalTimeoutMs: 10_000 }, {}, 250);
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    const repair = double.requests()[1]!;

    expect(repair.timeoutMs).toBeLessThan(10_000);
    expect(repair.timeoutMs).toBeLessThanOrEqual(10_000 - 250);
  });
});

describe('the repair', () => {
  it('accepts a valid repair and reports the repaired outcome', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('repaired');
    expect(outcome.repairCount).toBe(1);
  });

  it('makes exactly two provider requests and never a third', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    expect(double.requests()).toHaveLength(2);
  });

  it('names the failing field and the reason it failed', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    expect(double.requests()[1]!.userPrompt).toContain(CATEGORY_FAILURE);
  });

  it('re-states the task title and the description', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    const repair = double.requests()[1]!;

    expect(repair.userPrompt).toContain('Your previous answer did not satisfy the required output shape.');
    expect(repair.userPrompt).toContain('Problems found:');
    expect(repair.userPrompt).toContain('Reply with a single corrected JSON object and nothing else.');
    expect(repair.userPrompt).toContain(TITLE);
    expect(repair.userPrompt).toContain(DESCRIPTION);
  });

  it('keeps the system prompt, the model, the reasoning effort and the output budget of the first request', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    const first = double.requests()[0]!;
    const repair = double.requests()[1]!;

    expect(repair.systemPrompt).toBe(first.systemPrompt);
    expect(repair.model).toBe(first.model);
    expect(repair.reasoningEffort).toBe(first.reasoningEffort);
    expect(repair.maxOutputTokens).toBe(first.maxOutputTokens);
    expect(repair.userPrompt).not.toBe(first.userPrompt);
  });

  it('omits the reasoning effort from the repair when it is not configured', async () => {
    const { operation, double } = aHarness({}, { reasoningEffort: undefined });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    await operation.classify(aRequest());

    expect(double.requests()[0]!.reasoningEffort).toBe('');
    expect(double.requests()[1]!.reasoningEffort).toBe('');
  });

  it('fails with the invalid-output class when the repair stays invalid', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('invalid_output');
    expect(outcome.repairCount).toBe(1);
  });

  it('carries no result members when the work failed', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect('result' in outcome).toBe(false);
  });

  it('issues no repair when the budget has already expired', async () => {
    const { operation, double } = aHarness({}, {}, 60_000);
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('timeout');
    expect(outcome.repairCount).toBe(0);
    expect(double.requests()).toHaveLength(1);
  });

  it('issues no request at all when the budget is already gone', async () => {
    const { operation, double } = aHarness({ attemptTimeoutMs: 0, totalTimeoutMs: 0 });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('timeout');
    expect(double.requests()).toHaveLength(0);
  });

  it('ends with the failure class of the repair call and makes no further request', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptThrottle();

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('throttled');
    expect(double.requests()).toHaveLength(2);
  });

  it('keeps the refused answer on the outcome for the quarantine record', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.rawOutput).toBe(INVALID_ANSWER);
  });

  it('issues no repair when the call budget allows only the first answer', async () => {
    const { operation, double } = aHarness({ maxCallsPerRequest: 1 });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('invalid_output');
    expect(outcome.rawOutput).toBe(INVALID_ANSWER);
    expect(double.requests()).toHaveLength(1);
  });
});

describe('a prompt that cannot be rendered', () => {
  it('answers a typed invalid-input error rather than an internal error', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'strata-prompt-'));
    writeFileSync(
      join(directory, 'asset.txt'),
      [
        '# Role',
        '',
        'You classify `{{title}}`.',
        '',
        '# Input',
        'title: {{title}}',
        'description: {{description}}',
        'question: {{question}}',
        '',
      ].join('\n'),
      'utf8',
    );

    const operation = new ClassificationOperation(
      { complete: jest.fn() },
      readPromptAsset(directory),
      toAiSettings(configuration()),
      () => 0,
    );

    await expect(operation.classify(aRequest())).rejects.toBeInstanceOf(AiInvalidInputError);
  });
});

describe('the failure classes', () => {
  it.each([
    {
      name: 'a throttled provider',
      script: (double: DeterministicProviderDouble) => double.scriptThrottle(),
      class: 'throttled',
    },
    {
      name: 'an unavailable provider',
      script: (double: DeterministicProviderDouble) => double.scriptUnavailable(),
      class: 'unavailable',
    },
    {
      name: 'a provider that ran out of time',
      script: (double: DeterministicProviderDouble) => double.scriptTimeout(),
      class: 'timeout',
    },
    {
      name: 'a provider that rejected the credential',
      script: (double: DeterministicProviderDouble) => double.scriptRejectedCredential(),
      class: 'credential_rejected',
    },
    {
      name: 'a request the provider refused as malformed',
      script: (double: DeterministicProviderDouble) => double.scriptFailure({ class: 'unavailable', retryable: false }),
      class: 'unavailable',
    },
  ])('ends with the $class class for $name and repairs nothing', async ({ script, class: failureClass }) => {
    const { operation, double } = aHarness();
    script(double);

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe(failureClass);
    expect(double.requests()).toHaveLength(1);
    expect(outcome.repairCount).toBe(0);
  });

  it('does not swallow a failure that is not a provider failure', async () => {
    const { operation, double } = aHarness();

    await expect(operation.classify(aRequest())).rejects.toThrow(UnstubbedProviderError);
    expect(double.requests()).toHaveLength(1);
  });
});

describe('the confidence', () => {
  it('expresses an unsure classification as other and keeps the confidence it came with', async () => {
    const low = aHarness();
    const high = aHarness();

    low.double.scriptResult({
      text: JSON.stringify({
        category: 'bug',
        priority: 'high',
        confidence: 0.4,
        reason: 'The cart totals endpoint returns a null total.',
        suggestedLabels: [],
      }),
      usage: {},
    });
    high.double.scriptResult({
      text: JSON.stringify({
        category: 'bug',
        priority: 'high',
        confidence: 0.99,
        reason: 'The cart totals endpoint returns a null total.',
        suggestedLabels: [],
      }),
      usage: {},
    });

    const lowOutcome = await low.operation.classify(aRequest());
    const highOutcome = await high.operation.classify(aRequest());

    expect(lowOutcome.status).toBe('success');
    expect(highOutcome.status).toBe('success');
    expect(lowOutcome.repairCount).toBe(highOutcome.repairCount);
    expect(low.double.requests()).toHaveLength(high.double.requests().length);

    if (lowOutcome.status === 'failed' || highOutcome.status === 'failed') {
      throw new Error('the work failed');
    }

    expect(lowOutcome.result.category).toBe('other');
    expect(lowOutcome.result.priority).toBe(highOutcome.result.priority);
    expect(lowOutcome.result.reason).toBe(highOutcome.result.reason);
    expect(lowOutcome.result.confidence).toBe(0.4);
    expect(highOutcome.result.category).toBe('bug');
    expect(highOutcome.result.confidence).toBe(0.99);
  });

  it('repairs an invalid answer whatever its confidence', async () => {
    const { operation, double } = aHarness();
    double.scriptResult({
      text: JSON.stringify({
        category: 'ui-polish',
        priority: 'high',
        confidence: 0.4,
        reason: 'The work is not a defect.',
        suggestedLabels: [],
      }),
      usage: {},
    });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('repaired');
    expect(double.requests()).toHaveLength(2);
  });
});

describe('the kill switch', () => {
  it('answers with the deterministic fallback before any provider request', async () => {
    const { operation, double } = aHarness({ enabled: false });

    const outcome = await operation.classify(aRequest());

    expect(double.requests()).toHaveLength(0);
    expect(outcome.status).toBe('success');
    expect(outcome.repairCount).toBe(0);
  });

  it('names no model, because no model was asked', async () => {
    const { operation } = aHarness({ enabled: false });

    const outcome = await operation.classify(aRequest());

    expect(outcome.model).toBe('');
    expect(outcome.durationMs).toBe(0);
  });

  it('gives the same answer every time', async () => {
    const first = await aHarness({ enabled: false }).operation.classify(aRequest());
    const second = await aHarness({ enabled: false }).operation.classify(aRequest());

    expect(first).toEqual(second);
  });

  it('carries the five result members of the fallback', async () => {
    const { operation } = aHarness({ enabled: false });

    const outcome = await operation.classify(aRequest());

    if (outcome.status === 'failed') {
      throw new Error('the work failed');
    }

    expect(outcome.result).toEqual({
      category: 'other',
      priority: 'medium',
      confidence: 0,
      reason: 'The AI capability is disabled: no model was asked.',
      suggestedLabels: [],
    });
  });
});
