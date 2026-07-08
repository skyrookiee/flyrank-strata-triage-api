import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { validateDecisionRequest } from '../../src/capabilities/task-management/decision-request';

function detailsOf(body: unknown): readonly ErrorDetail[] {
  try {
    validateDecisionRequest(body);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return error.details ?? [];
    }
    throw error;
  }
  throw new Error('the question was accepted but a refusal was expected');
}

function fieldsOf(body: unknown): string[] {
  return detailsOf(body)
    .map((detail) => detail.field)
    .sort();
}

describe('the decision question', () => {
  it('accepts a question and keeps it', () => {
    expect(validateDecisionRequest({ question: 'Is this a defect?' })).toEqual({
      question: 'Is this a defect?',
    });
  });

  it('trims the question it accepts', () => {
    expect(validateDecisionRequest({ question: '  Is this a defect?  ' })).toEqual({
      question: 'Is this a defect?',
    });
  });

  it('accepts a question of one character', () => {
    expect(validateDecisionRequest({ question: '?' })).toEqual({ question: '?' });
  });

  it('accepts a question of exactly five hundred characters', () => {
    expect(validateDecisionRequest({ question: 'x'.repeat(500) })).toEqual({
      question: 'x'.repeat(500),
    });
  });

  it('refuses a body that is not an object', () => {
    expect(fieldsOf('Is this a defect?')).toEqual(['body']);
    expect(fieldsOf(['Is this a defect?'])).toEqual(['body']);
    expect(fieldsOf(null)).toEqual(['body']);
    expect(fieldsOf(undefined)).toEqual(['body']);
    expect(fieldsOf(42)).toEqual(['body']);
  });

  it('refuses a body that names no question', () => {
    expect(fieldsOf({})).toEqual(['question']);
    expect(detailsOf({})[0]?.message).toBe('is required');
  });

  it('refuses a question that is not a string', () => {
    expect(fieldsOf({ question: 42 })).toEqual(['question']);
    expect(fieldsOf({ question: null })).toEqual(['question']);
    expect(fieldsOf({ question: ['Is this a defect?'] })).toEqual(['question']);
    expect(detailsOf({ question: 42 })[0]?.message).toBe('must be a string');
  });

  it('refuses a question that is empty or only whitespace', () => {
    expect(fieldsOf({ question: '' })).toEqual(['question']);
    expect(fieldsOf({ question: '   ' })).toEqual(['question']);
    expect(detailsOf({ question: '   ' })[0]?.message).toBe('must not be empty');
  });

  it('refuses a question of more than five hundred characters', () => {
    expect(fieldsOf({ question: 'x'.repeat(501) })).toEqual(['question']);
    expect(detailsOf({ question: 'x'.repeat(501) })[0]?.message).toBe('must be at most 500 characters');
  });

  it('refuses a member the request does not have, naming it', () => {
    expect(fieldsOf({ question: 'Is this a defect?', answer: 'YES' })).toEqual(['answer']);
  });

  it('names every offending member in one refusal', () => {
    expect(fieldsOf({ question: 42, answer: 'YES', model: 'a-model' })).toEqual(['answer', 'model', 'question']);
  });
});
