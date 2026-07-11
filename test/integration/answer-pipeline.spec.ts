import { Test } from '@nestjs/testing';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort, ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import { parseAnswer } from '../../src/capabilities/ai-triage/response/answer-parser';
import {
  readClassification,
  validateClassification,
} from '../../src/capabilities/ai-triage/response/classification-validator';
import type { PermittedValues } from '../../src/capabilities/ai-triage/response/classification-validator';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';
import { ProviderTestingModule } from '../support/provider-testing.module';

const PERMITTED: PermittedValues = { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES };

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.9,
  reason: 'The cart totals endpoint returns a null total for zero-item carts.',
  suggestedLabels: ['checkout'],
});

const INVALID_ANSWER = JSON.stringify({
  category: 'ui-polish',
  priority: 'high',
  confidence: 0.9,
  reason: 'The model could not tell what the task was about.',
  suggestedLabels: [],
});

function aRequest(): ProviderRequest {
  return {
    kind: 'classification',
    systemPrompt: 'the instructions',
    userPrompt: 'the task text',
    model: 'strata-model',
    reasoningEffort: 'medium',
    maxOutputTokens: 512,
    timeoutMs: 30_000,
  };
}

describe('the answer pipeline against the provider double', () => {
  let provider: ProviderPort;
  let double: DeterministicProviderDouble;

  beforeEach(async () => {
    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();
    provider = module.get<ProviderPort>(PROVIDER_PORT);
    double = module.get(DeterministicProviderDouble);
    double.reset();
  });

  it('turns the answer the provider returns into a classification', async () => {
    double.scriptResult({ text: VALID_ANSWER, usage: {} });

    const result = await provider.complete(aRequest());
    const outcome = readClassification(result.text, PERMITTED);

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected the answer to be accepted');
    }
    expect(outcome.classification).toEqual({
      category: 'bug',
      priority: 'high',
      confidence: 0.9,
      reason: 'The cart totals endpoint returns a null total for zero-item carts.',
      suggestedLabels: ['checkout'],
    });
    expect(double.requests()).toHaveLength(1);
  });

  it('turns an invalid answer into the failure list', async () => {
    double.scriptInvalidOutput(INVALID_ANSWER);

    const result = await provider.complete(aRequest());
    const outcome = readClassification(result.text, PERMITTED);

    expect(outcome).toEqual({
      ok: false,
      failures: [
        {
          field: 'category',
          rule: 'must be one of the permitted category values',
          value: 'ui-polish',
        },
      ],
    });
  });

  it('agrees with the stages it composes', async () => {
    double.scriptInvalidOutput(INVALID_ANSWER);

    const result = await provider.complete(aRequest());
    const parsed = parseAnswer(result.text);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error('expected the answer to be parsed');
    }

    const outcome = readClassification(result.text, PERMITTED);

    expect(outcome).toEqual({
      ok: false,
      failures: validateClassification(parsed.value, PERMITTED),
    });
  });
});
