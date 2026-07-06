import { toTaskClassification } from '../../src/capabilities/task-management/domain/classification-values';
import { AiInvalidOutputError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the classification values', () => {
  it('holds the domain’s own category and priority', () => {
    expect(toTaskClassification({ category: 'bug', priority: 'high' })).toEqual({
      category: 'bug',
      priority: 'high',
    });
  });

  it('refuses a category the domain does not hold', () => {
    expect(() => toTaskClassification({ category: 'ui-polish', priority: 'high' })).toThrow(AiInvalidOutputError);
  });

  it('refuses a priority the domain does not hold', () => {
    expect(() => toTaskClassification({ category: 'bug', priority: 'whenever' })).toThrow(AiInvalidOutputError);
  });
});
