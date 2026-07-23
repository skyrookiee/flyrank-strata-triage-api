import { Test } from '@nestjs/testing';
import { AiTriageModule } from '../../src/capabilities/ai-triage/ai-triage.module';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { ClassificationRequest } from '../../src/capabilities/ai-triage/classification/classification-operation';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { CONFIGURATION } from '../../src/capabilities/service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';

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

function configuration(): ServiceConfiguration {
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
      name: 'strata_test',
      user: 'strata',
      password: 'a-test-password',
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

async function anOperation(double: DeterministicProviderDouble): Promise<ClassificationOperation> {
  const module = await Test.createTestingModule({ imports: [AiTriageModule] })
    .overrideProvider(CONFIGURATION)
    .useValue(configuration())
    .overrideProvider(PROVIDER_PORT)
    .useValue(double)
    .compile();

  return module.get(ClassificationOperation);
}

function aRequest(): ClassificationRequest {
  return {
    title: TITLE,
    description: DESCRIPTION,
    permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
  };
}

describe('the classification operation with the provider double', () => {
  it('produces the success outcome from a valid first answer and asks once', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({
      text: VALID_ANSWER,
      requestId: 'provider-request-1',
      usage: { inputTokens: 120, outputTokens: 40 },
    });

    const operation = await anOperation(double);
    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('success');
    expect(outcome.repairCount).toBe(0);
    expect(outcome.promptVersion).toBe(loadPromptAsset().version);
    expect(outcome.inputTokens).toBe(120);
    expect(outcome.outputTokens).toBe(40);
    expect(double.requests()).toHaveLength(1);
  });

  it('produces the repaired outcome from one repair and asks twice', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const operation = await anOperation(double);
    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('repaired');
    expect(outcome.repairCount).toBe(1);
    expect(double.requests()).toHaveLength(2);
  });

  it('quotes the failures and the task text back in the repair request', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const operation = await anOperation(double);
    await operation.classify(aRequest());

    const repair = double.requests()[1]!;

    expect(repair.userPrompt).toContain(CATEGORY_FAILURE);
    expect(repair.userPrompt).toContain(TITLE);
    expect(repair.userPrompt).toContain(DESCRIPTION);
    expect(repair.systemPrompt).toBe(loadPromptAsset().systemPrompt);
  });

  it('ends with the invalid-output class and asks twice when the repair stays invalid', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });
    double.scriptResult({ text: INVALID_ANSWER, usage: {} });

    const operation = await anOperation(double);
    const outcome = await operation.classify(aRequest());

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      throw new Error('the work did not fail');
    }

    expect(outcome.failureClass).toBe('invalid_output');
    expect('result' in outcome).toBe(false);
    expect(double.requests()).toHaveLength(2);
  });
});
