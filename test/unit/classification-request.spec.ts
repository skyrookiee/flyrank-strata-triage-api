import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { validateClassificationOverride } from '../../src/capabilities/task-management/classification-request';

function detailsOf(body: unknown): readonly ErrorDetail[] {
  try {
    validateClassificationOverride(body);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return error.details ?? [];
    }
    throw error;
  }
  throw new Error('the override was accepted but a refusal was expected');
}

function fieldsOf(body: unknown): string[] {
  return detailsOf(body)
    .map((detail) => detail.field)
    .sort();
}

describe('the classification override', () => {
  it('accepts an absent body and an empty one, and names no text', () => {
    expect(validateClassificationOverride(undefined)).toEqual({});
    expect(validateClassificationOverride(null)).toEqual({});
    expect(validateClassificationOverride({})).toEqual({});
  });

  it('keeps a named member and leaves the other one absent', () => {
    expect(validateClassificationOverride({ title: 'Checkout returns 500' })).toEqual({
      title: 'Checkout returns 500',
    });
    expect(validateClassificationOverride({ description: 'Reproduced on staging' })).toEqual({
      description: 'Reproduced on staging',
    });
  });

  it('carries both members when the body names both', () => {
    expect(
      validateClassificationOverride({ title: 'Checkout returns 500', description: 'Reproduced on staging' }),
    ).toEqual({ title: 'Checkout returns 500', description: 'Reproduced on staging' });
  });

  it('accepts a title of one character and a description of none', () => {
    expect(validateClassificationOverride({ title: 'x' })).toEqual({ title: 'x' });
    expect(validateClassificationOverride({ description: '' })).toEqual({ description: '' });
  });

  it('trims the title it accepts, as the domain does', () => {
    expect(validateClassificationOverride({ title: '  Checkout returns 500  ' })).toEqual({
      title: 'Checkout returns 500',
    });
  });

  it('refuses a member the override does not have, naming it', () => {
    expect(fieldsOf({ status: 'open' })).toEqual(['status']);
    expect(fieldsOf({ title: 'A title', category: 'bug' })).toEqual(['category']);
  });

  it('refuses a title of more than two hundred characters, naming the title', () => {
    expect(fieldsOf({ title: 'x'.repeat(201) })).toEqual(['title']);
  });

  it('refuses a blank title, naming the title', () => {
    expect(fieldsOf({ title: '   ' })).toEqual(['title']);
  });

  it('refuses a title that is not a string, naming the title', () => {
    expect(fieldsOf({ title: 42 })).toEqual(['title']);
    expect(fieldsOf({ title: null })).toEqual(['title']);
  });

  it('refuses a description of more than four thousand characters, naming the description', () => {
    expect(fieldsOf({ description: 'x'.repeat(4001) })).toEqual(['description']);
  });

  it('accepts a description of exactly four thousand characters', () => {
    expect(validateClassificationOverride({ description: 'x'.repeat(4000) })).toEqual({
      description: 'x'.repeat(4000),
    });
  });

  it('refuses a description that is not a string, naming the description', () => {
    expect(fieldsOf({ description: 42 })).toEqual(['description']);
    expect(fieldsOf({ description: null })).toEqual(['description']);
  });

  it('names every offending member in one refusal', () => {
    expect(fieldsOf({ title: 'x'.repeat(201), description: 'y'.repeat(4001), status: 'open' })).toEqual([
      'description',
      'status',
      'title',
    ]);
  });

  it('refuses a body that is not an object', () => {
    expect(fieldsOf('a title')).toEqual(['body']);
    expect(fieldsOf(['a title'])).toEqual(['body']);
  });
});
