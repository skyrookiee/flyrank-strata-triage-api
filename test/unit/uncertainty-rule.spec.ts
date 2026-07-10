import { readClassification } from '../../src/capabilities/ai-triage/response/classification-validator';
import type { PermittedValues } from '../../src/capabilities/ai-triage/response/classification-validator';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const PERMITTED: PermittedValues = { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES };

const WITHOUT_OTHER: PermittedValues = { categories: ['bug', 'feature'], priorities: TASK_PRIORITIES };

function anAnswer(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    category: 'bug',
    priority: 'high',
    confidence: 0.4,
    reason: 'The cart totals endpoint returns a null total.',
    suggestedLabels: ['payments'],
    ...overrides,
  });
}

function aReadClassification(
  overrides: Record<string, unknown> = {},
  permitted: PermittedValues = PERMITTED,
): {
  category: string;
  priority: string;
  confidence: number;
  reason: string;
  suggestedLabels: readonly string[];
} {
  const outcome = readClassification(anAnswer(overrides), permitted);
  if (!outcome.ok) {
    throw new Error(`the answer was refused: ${JSON.stringify(outcome.failures)}`);
  }

  return outcome.classification;
}

describe('the uncertainty rule', () => {
  it('expresses a classification the provider is unsure about as other', () => {
    expect(aReadClassification().category).toBe('other');
  });

  it('keeps the confidence the provider gave, below one half', () => {
    expect(aReadClassification().confidence).toBe(0.4);
  });

  it('leaves the priority, the reason and the labels alone', () => {
    const classification = aReadClassification();

    expect(classification.priority).toBe('high');
    expect(classification.reason).toBe('The cart totals endpoint returns a null total.');
    expect(classification.suggestedLabels).toEqual(['payments']);
  });

  it('leaves a classification the provider is sure about alone', () => {
    expect(aReadClassification({ confidence: 0.95 }).category).toBe('bug');
  });

  it('leaves a classification at exactly one half alone', () => {
    expect(aReadClassification({ confidence: 0.5 }).category).toBe('bug');
  });

  it('leaves a classification that is already other alone', () => {
    const classification = aReadClassification({ category: 'other', confidence: 0.2 });

    expect(classification.category).toBe('other');
    expect(classification.confidence).toBe(0.2);
  });

  it('leaves the classification alone when other is not a permitted category', () => {
    expect(aReadClassification({}, WITHOUT_OTHER).category).toBe('bug');
  });
});
