import { readDecision } from '../../src/capabilities/ai-triage/decision/decision-validator';
import { readClassification } from '../../src/capabilities/ai-triage/response/classification-validator';
import { StubProvider } from '../../src/capabilities/ai-triage/provider/stub-provider';
import type { ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const permitted = { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES };

function request(kind: ProviderRequest['kind']): ProviderRequest {
  return {
    kind,
    systemPrompt: 'the instructions',
    userPrompt: 'the task text',
    model: 'the-model',
    reasoningEffort: 'low',
    maxOutputTokens: 400,
    timeoutMs: 1000,
  };
}

describe('the local provider', () => {
  it('answers a classification the validator accepts', async () => {
    const result = await new StubProvider().complete(request('classification'));

    const outcome = readClassification(result.text, permitted);

    expect(outcome.ok).toBe(true);

    if (outcome.ok) {
      expect(outcome.classification.category).toBe('other');
      expect(outcome.classification.priority).toBe('medium');
      expect(outcome.classification.confidence).toBeLessThan(0.5);
      expect(outcome.classification.reason.length).toBeGreaterThan(0);
    }
  });

  it('answers a decision the validator accepts', async () => {
    const result = await new StubProvider().complete(request('decision'));

    const outcome = readDecision(result.text);

    expect(outcome).toEqual({ ok: true, decision: 'NO' });
  });

  it('answers the same way every time', async () => {
    const provider = new StubProvider();

    const first = await provider.complete(request('classification'));
    const second = await provider.complete(request('classification'));

    expect(first.text).toBe(second.text);
  });

  it('reports no token use, because no model was asked', async () => {
    const result = await new StubProvider().complete(request('classification'));

    expect(result.usage).toEqual({});
  });
});
