import {
  assertWithinInputBudget,
  estimateRequestTokens,
  estimateTokens,
} from '../../src/capabilities/service-runtime/limits/input-budget';
import { AiRequestTooLargeError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the input budget', () => {
  it('estimates the tokens of a piece of text from its length', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });

  it('counts both messages of a request', () => {
    expect(estimateRequestTokens('abcd', 'efgh')).toBe(2);
    expect(estimateRequestTokens('', 'efgh')).toBe(1);
  });

  it('allows a request that is inside the budget', () => {
    expect(() => assertWithinInputBudget('abcd', 'efgh', 10)).not.toThrow();
  });

  it('refuses a request that is over the budget', () => {
    expect(() => assertWithinInputBudget('a'.repeat(400), 'b'.repeat(400), 10)).toThrow(AiRequestTooLargeError);
  });

  it('refuses a request that is exactly one token over the budget', () => {
    expect(() => assertWithinInputBudget('abcd', 'efgh', 1)).toThrow(AiRequestTooLargeError);
  });

  it('allows a request that is exactly on the budget', () => {
    expect(() => assertWithinInputBudget('abcd', 'efgh', 2)).not.toThrow();
  });
});
