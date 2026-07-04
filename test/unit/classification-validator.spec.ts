import { renderFailure } from '../../src/capabilities/ai-triage/response/answer-failure';
import {
  normaliseClassification,
  normaliseConfidence,
  readClassification,
  validateClassification,
} from '../../src/capabilities/ai-triage/response/classification-validator';
import type {
  AnswerOutcome,
  Classification,
  PermittedValues,
} from '../../src/capabilities/ai-triage/response/classification-validator';
import type { Failure } from '../../src/capabilities/ai-triage/response/answer-failure';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const PERMITTED: PermittedValues = { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES };

const OTHER_PERMITTED: PermittedValues = { categories: ['ui-polish'], priorities: ['urgent'] };

function aClassification(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    category: 'bug',
    priority: 'high',
    confidence: 0.9,
    reason: 'The cart totals endpoint returns a null total for zero-item carts.',
    suggestedLabels: [],
    ...overrides,
  };
}

function anAnswer(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify(aClassification(overrides));
}

function without(member: string): Record<string, unknown> {
  const answer = aClassification();
  delete answer[member];

  return answer;
}

function expectAccepted(outcome: AnswerOutcome): Classification {
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) {
    throw new Error('expected the answer to be accepted');
  }

  return outcome.classification;
}

function expectFailures(outcome: AnswerOutcome): readonly Failure[] {
  expect(outcome.ok).toBe(false);
  if (outcome.ok) {
    throw new Error('expected the answer to be refused');
  }

  return outcome.failures;
}

describe('a valid answer', () => {
  it('is accepted and carries the five members', () => {
    const classification = expectAccepted(readClassification(anAnswer(), PERMITTED));

    expect(classification).toEqual({
      category: 'bug',
      priority: 'high',
      confidence: 0.9,
      reason: 'The cart totals endpoint returns a null total for zero-item carts.',
      suggestedLabels: [],
    });
  });

  it('carries nothing but the five members', () => {
    const classification = expectAccepted(readClassification(anAnswer(), PERMITTED));

    expect(Object.keys(classification).sort()).toEqual([
      'category',
      'confidence',
      'priority',
      'reason',
      'suggestedLabels',
    ]);
  });

  it('is accepted when the whole answer is a fenced block', () => {
    const outcome = readClassification('```json\n' + anAnswer() + '\n```', PERMITTED);

    expect(expectAccepted(outcome).category).toBe('bug');
  });

  it('is accepted when a fence and prose surround the object', () => {
    const outcome = readClassification(
      'Here is the classification:\n```json\n' + anAnswer() + '\n```\nHope that helps.',
      PERMITTED,
    );

    expect(expectAccepted(outcome).priority).toBe('high');
  });

  it('is accepted with an empty label list', () => {
    const outcome = readClassification(anAnswer({ suggestedLabels: [] }), PERMITTED);

    expect(expectAccepted(outcome).suggestedLabels).toEqual([]);
  });
});

describe('a category outside the permitted values', () => {
  it('is refused with one failure naming the category', () => {
    const outcome = readClassification(anAnswer({ category: 'ui-polish' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'category',
        rule: 'must be one of the permitted category values',
        value: 'ui-polish',
      },
    ]);
  });

  it('that is not a string is refused with the type of the value', () => {
    const outcome = readClassification(anAnswer({ category: 42 }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'category',
        rule: 'must be one of the permitted category values',
        value: 'number',
      },
    ]);
  });

  it('is rendered with the offending value in double quotes', () => {
    const failures = expectFailures(readClassification(anAnswer({ category: 'ui-polish' }), PERMITTED));

    expect(renderFailure(failures[0]!)).toBe('- category must be one of the permitted category values — "ui-polish"');
  });
});

describe('a priority outside the permitted values', () => {
  it('is refused with one failure naming the priority', () => {
    const outcome = readClassification(anAnswer({ priority: 'urgent' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'priority',
        rule: 'must be one of the permitted priority values',
        value: 'urgent',
      },
    ]);
  });

  it('that is not a string is refused with the type of the value', () => {
    const outcome = readClassification(anAnswer({ priority: true }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'priority',
        rule: 'must be one of the permitted priority values',
        value: 'boolean',
      },
    ]);
  });
});

describe('a confidence', () => {
  it('that is a string is refused', () => {
    const outcome = readClassification(anAnswer({ confidence: 'high' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'confidence', rule: 'must be a number between 0 and 1', value: 'string' },
    ]);
  });

  it('that is a boolean is refused', () => {
    const outcome = readClassification(anAnswer({ confidence: true }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'confidence', rule: 'must be a number between 0 and 1', value: 'boolean' },
    ]);
  });

  it('above one is refused', () => {
    const outcome = readClassification(anAnswer({ confidence: 1.4 }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'confidence', rule: 'must be a number between 0 and 1', value: '1.4' },
    ]);
  });

  it('below zero is refused', () => {
    const outcome = readClassification(anAnswer({ confidence: -0.1 }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'confidence', rule: 'must be a number between 0 and 1', value: '-0.1' },
    ]);
  });

  it('that is not a finite number is refused', () => {
    const failures = validateClassification(aClassification({ confidence: Number.NaN }), PERMITTED);

    expect(failures).toEqual([{ field: 'confidence', rule: 'must be a number between 0 and 1', value: 'NaN' }]);
  });

  it('that is infinite is refused', () => {
    const failures = validateClassification(aClassification({ confidence: Number.POSITIVE_INFINITY }), PERMITTED);

    expect(failures).toEqual([{ field: 'confidence', rule: 'must be a number between 0 and 1', value: 'Infinity' }]);
  });

  it('of exactly zero is accepted', () => {
    const outcome = readClassification(anAnswer({ confidence: 0 }), PERMITTED);

    expect(expectAccepted(outcome).confidence).toBe(0);
  });

  it('of exactly one is accepted', () => {
    const outcome = readClassification(anAnswer({ confidence: 1 }), PERMITTED);

    expect(expectAccepted(outcome).confidence).toBe(1);
  });
});

describe('a reason', () => {
  it('that is empty is refused', () => {
    const outcome = readClassification(anAnswer({ reason: '' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'reason', rule: 'must be a string of 1 to 500 characters', value: '' },
    ]);
  });

  it('of exactly five hundred characters is accepted', () => {
    const outcome = readClassification(anAnswer({ reason: 'a'.repeat(500) }), PERMITTED);

    expect(expectAccepted(outcome).reason).toBe('a'.repeat(500));
  });

  it('of five hundred and one characters is refused and is reported by its length', () => {
    const outcome = readClassification(anAnswer({ reason: 'a'.repeat(501) }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'reason', rule: 'must be a string of 1 to 500 characters', value: '501 characters' },
    ]);
  });

  it('that is not a string is refused', () => {
    const outcome = readClassification(anAnswer({ reason: 42 }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'reason', rule: 'must be a string of 1 to 500 characters', value: 'number' },
    ]);
  });
});

describe('the suggested labels', () => {
  it('are refused when they are not an array', () => {
    const outcome = readClassification(anAnswer({ suggestedLabels: 'checkout' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'suggestedLabels',
        rule: 'must be an array of at most 5 strings of at most 40 characters',
        value: 'string',
      },
    ]);
  });

  it('are refused when there are six of them', () => {
    const labels = ['a', 'b', 'c', 'd', 'e', 'f'];
    const outcome = readClassification(anAnswer({ suggestedLabels: labels }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'suggestedLabels',
        rule: 'must be an array of at most 5 strings of at most 40 characters',
        value: '6 items',
      },
    ]);
  });

  it('are accepted when there are five of them and each is within the bound', () => {
    const labels = ['a', 'b', 'c', 'd', 'e'];
    const outcome = readClassification(anAnswer({ suggestedLabels: labels }), PERMITTED);

    expect(expectAccepted(outcome).suggestedLabels).toEqual(labels);
  });

  it('are refused when one of them is longer than forty characters', () => {
    const label = 'a'.repeat(41);
    const outcome = readClassification(anAnswer({ suggestedLabels: ['checkout', label] }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'suggestedLabels',
        rule: 'must be an array of at most 5 strings of at most 40 characters',
        value: label,
      },
    ]);
  });

  it('are refused when one of them is a nested array', () => {
    const outcome = readClassification(anAnswer({ suggestedLabels: [['nested']] }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'suggestedLabels',
        rule: 'must be an array of at most 5 strings of at most 40 characters',
        value: 'array',
      },
    ]);
  });
});

describe('an absent member', () => {
  it.each(['category', 'priority', 'confidence', 'reason', 'suggestedLabels'])(
    'is refused with one failure naming %s',
    (member) => {
      const outcome = readClassification(JSON.stringify(without(member)), PERMITTED);

      expect(expectFailures(outcome)).toEqual([{ field: member, rule: 'is required', value: 'missing' }]);
    },
  );
});

describe('an unknown member', () => {
  it('is refused with one failure naming it', () => {
    const outcome = readClassification(anAnswer({ severity: 'high' }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([{ field: 'severity', rule: 'is not an allowed member', value: 'high' }]);
  });

  it('is refused once for each unknown member, in the order the members appear', () => {
    const outcome = readClassification(anAnswer({ severity: 'high', urgency: 2 }), PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'severity', rule: 'is not an allowed member', value: 'high' },
      { field: 'urgency', rule: 'is not an allowed member', value: '2' },
    ]);
  });
});

describe('an answer that is not an object', () => {
  const NOT_OBJECTS: ReadonlyArray<readonly [string, unknown, string]> = [
    ['an array', [], 'array'],
    ['a string', 'a string', 'string'],
    ['a number', 42, 'number'],
    ['a boolean', true, 'boolean'],
    ['null', null, 'null'],
  ];

  it.each(NOT_OBJECTS)('that is %s is refused against the response field', (_label, value, described) => {
    const failures = validateClassification(value, PERMITTED);

    expect(failures).toEqual([{ field: 'response', rule: 'must be a JSON object', value: described }]);
    expect(failures.filter((failure) => failure.field !== 'response')).toHaveLength(0);
  });
});

describe('an answer that is wrong in several ways', () => {
  it('reports every failure rather than the first', () => {
    const outcome = readClassification(
      anAnswer({ category: 'ui-polish', priority: 'urgent', confidence: 1.4 }),
      PERMITTED,
    );

    expect(expectFailures(outcome)).toEqual([
      {
        field: 'category',
        rule: 'must be one of the permitted category values',
        value: 'ui-polish',
      },
      {
        field: 'priority',
        rule: 'must be one of the permitted priority values',
        value: 'urgent',
      },
      { field: 'confidence', rule: 'must be a number between 0 and 1', value: '1.4' },
    ]);
  });

  it('reports the members in the fixed order', () => {
    const outcome = readClassification(
      anAnswer({ suggestedLabels: 'checkout', reason: '', confidence: 1.4, priority: 'urgent', category: 'ui-polish' }),
      PERMITTED,
    );

    expect(expectFailures(outcome).map((failure) => failure.field)).toEqual([
      'category',
      'priority',
      'confidence',
      'reason',
      'suggestedLabels',
    ]);
  });
});

describe('the normalised confidence', () => {
  it('is rounded to three decimal places', () => {
    expect(normaliseConfidence(0.98765)).toBe(0.988);
  });

  it('is unchanged at the bottom of the range', () => {
    expect(normaliseConfidence(0)).toBe(0);
  });

  it('is unchanged at the top of the range', () => {
    expect(normaliseConfidence(1)).toBe(1);
  });

  it('is unchanged just below the top of the range', () => {
    expect(normaliseConfidence(0.999)).toBe(0.999);
  });

  it('is rounded on the classification as well', () => {
    const classification = expectAccepted(readClassification(anAnswer({ confidence: 0.98765 }), PERMITTED));

    expect(classification.confidence).toBe(0.988);
  });
});

describe('the normalised classification', () => {
  it('carries the five members of an accepted value and nothing else', () => {
    const classification = normaliseClassification(
      aClassification({ confidence: 0.98765, suggestedLabels: ['checkout'] }),
    );

    expect(classification).toEqual({
      category: 'bug',
      priority: 'high',
      confidence: 0.988,
      reason: 'The cart totals endpoint returns a null total for zero-item carts.',
      suggestedLabels: ['checkout'],
    });
    expect(Object.keys(classification).sort()).toEqual([
      'category',
      'confidence',
      'priority',
      'reason',
      'suggestedLabels',
    ]);
  });

  it('carries empty members for a value that carries none', () => {
    const empty = {
      category: '',
      priority: '',
      confidence: 0,
      reason: '',
      suggestedLabels: [],
    };

    expect(normaliseClassification({})).toEqual(empty);
    expect(normaliseClassification('not an object')).toEqual(empty);
  });
});

describe('the permitted values', () => {
  it("are the ones the caller supplies, not a list of the validator's own", () => {
    const accepted = validateClassification(
      aClassification({ category: 'ui-polish', priority: 'urgent' }),
      OTHER_PERMITTED,
    );
    const refused = validateClassification(aClassification(), OTHER_PERMITTED);

    expect(accepted).toEqual([]);
    expect(refused.map((failure) => failure.field)).toEqual(['category', 'priority']);
  });

  it('accept every value of the set the caller supplies', () => {
    for (const category of OTHER_PERMITTED.categories) {
      expect(validateClassification(aClassification({ category, priority: 'urgent' }), OTHER_PERMITTED)).toEqual([]);
    }
    for (const priority of OTHER_PERMITTED.priorities) {
      expect(validateClassification(aClassification({ category: 'ui-polish', priority }), OTHER_PERMITTED)).toEqual([]);
    }
  });

  it('refuse every value of the domain that the supplied set does not carry', () => {
    for (const category of TASK_CATEGORIES) {
      const failures = validateClassification(aClassification({ category, priority: 'urgent' }), OTHER_PERMITTED);

      expect(failures).toEqual([
        {
          field: 'category',
          rule: 'must be one of the permitted category values',
          value: category,
        },
      ]);
    }
    for (const priority of TASK_PRIORITIES) {
      const failures = validateClassification(aClassification({ category: 'ui-polish', priority }), OTHER_PERMITTED);

      expect(failures).toEqual([
        {
          field: 'priority',
          rule: 'must be one of the permitted priority values',
          value: priority,
        },
      ]);
    }
  });

  it('accept every category and every priority of the domain when the domain supplies them', () => {
    for (const category of TASK_CATEGORIES) {
      expect(validateClassification(aClassification({ category }), PERMITTED)).toEqual([]);
    }
    for (const priority of TASK_PRIORITIES) {
      expect(validateClassification(aClassification({ priority }), PERMITTED)).toEqual([]);
    }
  });
});

describe('an answer that cannot be parsed', () => {
  it('is refused with the single failure of the parse stage', () => {
    const outcome = readClassification('{"category": bug}', PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'response', rule: 'must be a single JSON object', value: 'unparseable' },
    ]);
  });

  it('is refused with the single failure of the extract stage', () => {
    const outcome = readClassification('{"category":"bug"', PERMITTED);

    expect(expectFailures(outcome)).toEqual([
      { field: 'response', rule: 'must be a single JSON object', value: 'unterminated' },
    ]);
  });
});

describe("the caller's own text", () => {
  it('never reaches the failure list', () => {
    const echoed = `The task was titled Checkout returns 500 on empty cart. ${'x'.repeat(500)}`;
    const outcome = readClassification(anAnswer({ reason: echoed }), PERMITTED);

    const failures = expectFailures(outcome);
    const rendered = failures.map((failure) => renderFailure(failure)).join('\n');

    expect(rendered).not.toContain('Checkout returns 500 on empty cart');
    expect(failures[0]!.value).toBe(`${echoed.length} characters`);
  });

  it('never reaches the failure list through an unknown member', () => {
    const echoed = `The task was titled Checkout returns 500 on empty cart. ${'x'.repeat(500)}`;
    const outcome = readClassification(anAnswer({ severity: echoed }), PERMITTED);

    const failures = expectFailures(outcome);

    expect(failures[0]!.value).toBe(`${echoed.length} characters`);
    expect(failures.map((failure) => renderFailure(failure)).join('\n')).not.toContain(
      'Checkout returns 500 on empty cart',
    );
  });
});
