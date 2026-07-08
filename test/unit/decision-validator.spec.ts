import { readDecision } from '../../src/capabilities/ai-triage/decision/decision-validator';

describe('the decision validator', () => {
  it('accepts YES', () => {
    const outcome = readDecision('YES');

    expect(outcome.ok).toBe(true);
    expect(outcome.ok ? outcome.decision : '').toBe('YES');
  });

  it('accepts NO', () => {
    const outcome = readDecision('NO');

    expect(outcome.ok).toBe(true);
    expect(outcome.ok ? outcome.decision : '').toBe('NO');
  });

  it('accepts the answer whatever case it is written in', () => {
    expect(readDecision('yes').ok).toBe(true);
    expect(readDecision('No').ok).toBe(true);
  });

  it('accepts the answer with surrounding whitespace', () => {
    expect(readDecision('  YES \n').ok).toBe(true);
  });

  it('accepts the answer inside a code fence', () => {
    expect(readDecision('```\nYES\n```').ok).toBe(true);
  });

  it('accepts the answer beside reasoning markup', () => {
    expect(readDecision('<think>the task is a defect</think>\nYES').ok).toBe(true);
  });

  it('refuses an answer that is neither of the two', () => {
    const outcome = readDecision('MAYBE');

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? [] : outcome.failures).toEqual([
      { field: 'response', rule: 'must be exactly YES or NO', value: 'not YES or NO' },
    ]);
  });

  it('refuses an answer that carries prose around the word', () => {
    expect(readDecision('YES, because the cart returns null.').ok).toBe(false);
  });

  it('refuses an answer that carries a trailing full stop', () => {
    expect(readDecision('YES.').ok).toBe(false);
  });

  it('refuses an empty answer', () => {
    expect(readDecision('').ok).toBe(false);
  });

  it('refuses an answer that is not text', () => {
    const outcome = readDecision(42);

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? [] : outcome.failures).toEqual([
      { field: 'response', rule: 'must be exactly YES or NO', value: 'number' },
    ]);
  });

  it('keeps the answer out of the failure it reports', () => {
    const outcome = readDecision('MAYBE');

    expect(outcome.ok ? '' : JSON.stringify(outcome.failures)).not.toContain('MAYBE');
  });
});
