import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import type { ClassificationOutcome } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { toAttempt, toAttemptValues } from '../../src/capabilities/ai-triage/attempts/attempt-mapping';
import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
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

const RESULT = {
  category: 'bug',
  priority: 'high',
  confidence: 0.97,
  reason: 'The cart totals endpoint returns a null total for zero-item carts.',
  suggestedLabels: ['payments', 'regression'],
};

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

function aSuccessfulOutcome(): Extract<ClassificationOutcome, { status: 'success' }> {
  return {
    status: 'success',
    result: RESULT,
    model: 'a-model',
    promptVersion: 'a-prompt-version',
    inputTokens: 120,
    outputTokens: 40,
    durationMs: 412,
    repairCount: 0,
    providerRequestId: 'provider-request-1',
  };
}

function sourceFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      found.push(full);
    }
  }

  return found;
}

describe('the attempt mapping', () => {
  it('carries the five result members and no failure reason for a successful outcome', () => {
    const values = toAttemptValues(aSuccessfulOutcome());

    expect(values.status).toBe('success');
    expect(values.category).toBe('bug');
    expect(values.priority).toBe('high');
    expect(values.confidence).toBe(0.97);
    expect(values.reason).toBe(RESULT.reason);
    expect(values.suggested_labels).toEqual(RESULT.suggestedLabels);
    expect(values.failure_reason).toBeNull();
  });

  it('carries the same result members for a repaired outcome', () => {
    const values = toAttemptValues({
      ...aSuccessfulOutcome(),
      status: 'repaired',
      repairCount: 1,
    });

    expect(values.status).toBe('repaired');
    expect(values.category).toBe('bug');
    expect(values.priority).toBe('high');
    expect(values.confidence).toBe(0.97);
    expect(values.reason).toBe(RESULT.reason);
    expect(values.suggested_labels).toEqual(RESULT.suggestedLabels);
    expect(values.failure_reason).toBeNull();
  });

  it('carries the failure reason and none of the result members for a failed outcome', () => {
    const values = toAttemptValues({
      status: 'failed',
      failureClass: 'invalid_output',
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      durationMs: 88,
      repairCount: 1,
    });

    expect(values.status).toBe('failed');
    expect(values.failure_reason).toBe('invalid_output');
    expect(values.category).toBeNull();
    expect(values.priority).toBeNull();
    expect(values.confidence).toBeNull();
    expect(values.reason).toBeNull();
    expect(values.suggested_labels).toEqual([]);
  });

  it('carries the cost and the provenance of the attempt', () => {
    const values = toAttemptValues(aSuccessfulOutcome());

    expect(values.model).toBe('a-model');
    expect(values.prompt_version).toBe('a-prompt-version');
    expect(values.input_tokens).toBe(120);
    expect(values.output_tokens).toBe(40);
    expect(values.duration_ms).toBe(412);
    expect(values.repair_count).toBe(0);
    expect(values.provider_request_id).toBe('provider-request-1');
  });

  it('records a measurement that was never taken as absent rather than as zero', () => {
    const values = toAttemptValues({
      status: 'success',
      result: RESULT,
      model: 'a-model',
      promptVersion: 'a-prompt-version',
      durationMs: 88,
      repairCount: 0,
    });

    expect(values.input_tokens).toBeNull();
    expect(values.output_tokens).toBeNull();
    expect(values.provider_request_id).toBeNull();
  });

  it('records the counts of every provider request the attempt made', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({ text: INVALID_ANSWER, usage: { inputTokens: 10, outputTokens: 4 } });
    double.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 20, outputTokens: 8 } });

    const operation = new ClassificationOperation(double, loadPromptAsset(), toAiSettings(configuration()));
    const outcome = await operation.classify({
      title: TITLE,
      description: DESCRIPTION,
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });
    const values = toAttemptValues(outcome);

    expect(values.status).toBe('repaired');
    expect(values.input_tokens).toBe(30);
    expect(values.output_tokens).toBe(12);
    expect(values.repair_count).toBe(1);
  });

  it('takes the prompt version from the asset rather than from a literal in the source', () => {
    const version = loadPromptAsset().version;
    const offenders = sourceFiles(join(__dirname, '..', '..', 'src')).filter((file) =>
      readFileSync(file, 'utf8').includes(version),
    );

    expect(offenders).toEqual([]);
  });

  it('reads a stored row as the record of the attempt', () => {
    const createdAt = new Date('2026-10-25T09:14:02.771Z');
    const attempt = toAttempt({
      id: '33333333-3333-4333-8333-333333333333',
      task_id: '22222222-2222-4222-8222-222222222222',
      status: 'success',
      category: 'bug',
      priority: 'high',
      confidence: '0.970',
      reason: 'because',
      suggested_labels: ['payments'],
      failure_reason: null,
      model: 'a-model',
      prompt_version: 'a-prompt-version',
      provider_request_id: 'provider-request-1',
      input_tokens: 120,
      output_tokens: 40,
      duration_ms: 412,
      repair_count: 0,
      created_at: createdAt,
    });

    expect(attempt.taskId).toBe('22222222-2222-4222-8222-222222222222');
    expect(attempt.status).toBe('success');
    expect(attempt.confidence).toBeCloseTo(0.97);
    expect(attempt.suggestedLabels).toEqual(['payments']);
    expect(attempt.promptVersion).toBe('a-prompt-version');
    expect(attempt.createdAt).toBe(createdAt);
  });

  it('keeps a measurement the row does not carry absent', () => {
    const attempt = toAttempt({
      id: '33333333-3333-4333-8333-333333333333',
      task_id: '22222222-2222-4222-8222-222222222222',
      status: 'failed',
      category: null,
      priority: null,
      confidence: null,
      reason: null,
      suggested_labels: [],
      failure_reason: 'timeout',
      model: 'a-model',
      prompt_version: 'a-prompt-version',
      provider_request_id: null,
      input_tokens: null,
      output_tokens: null,
      duration_ms: 412,
      repair_count: 0,
      created_at: new Date('2026-10-25T09:14:02.771Z'),
    });

    expect(attempt.confidence).toBeNull();
    expect(attempt.inputTokens).toBeNull();
    expect(attempt.outputTokens).toBeNull();
    expect(attempt.providerRequestId).toBeNull();
    expect(attempt.failureReason).toBe('timeout');
  });
});
