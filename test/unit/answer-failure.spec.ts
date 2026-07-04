import { describeType, describeValue, renderFailure } from '../../src/capabilities/ai-triage/response/answer-failure';

describe('the rendered failure', () => {
  it('is a hyphen, the field, the rule, an em dash and the offending value in double quotes', () => {
    const line = renderFailure({ field: 'category', rule: 'is required', value: 'missing' });

    expect(line).toBe('- category is required — "missing"');
  });

  it('renders the rule of a member that carries the wrong value', () => {
    const line = renderFailure({
      field: 'category',
      rule: 'must be one of the permitted category values',
      value: 'ui-polish',
    });

    expect(line).toBe('- category must be one of the permitted category values — "ui-polish"');
  });

  it('is one line, whatever the offending value carries', () => {
    const line = renderFailure({
      field: 'suggestedLabels',
      rule: 'is not an allowed member',
      value: '6 items',
    });

    expect(line.split('\n')).toHaveLength(1);
  });
});

describe('the offending value', () => {
  it('names a value that is absent as missing', () => {
    expect(describeValue(undefined)).toBe('missing');
  });

  it('keeps a string of eighty characters or fewer as it is', () => {
    expect(describeValue('ui-polish')).toBe('ui-polish');
    expect(describeValue('a'.repeat(80))).toBe('a'.repeat(80));
  });

  it('describes a longer string by its length and never by its content', () => {
    const long = 'a'.repeat(501);

    expect(describeValue(long)).toBe('501 characters');
    expect(describeValue(long)).not.toContain('a'.repeat(20));
  });

  it('keeps the literal of a number, a boolean and null', () => {
    expect(describeValue(1.4)).toBe('1.4');
    expect(describeValue(-0.1)).toBe('-0.1');
    expect(describeValue(Number.NaN)).toBe('NaN');
    expect(describeValue(Number.POSITIVE_INFINITY)).toBe('Infinity');
    expect(describeValue(true)).toBe('true');
    expect(describeValue(false)).toBe('false');
    expect(describeValue(null)).toBe('null');
  });

  it('describes an array by its length', () => {
    expect(describeValue(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('6 items');
    expect(describeValue(['a'])).toBe('1 item');
    expect(describeValue([])).toBe('0 items');
  });

  it('describes an object as an object', () => {
    expect(describeValue({ category: 'bug' })).toBe('object');
  });
});

describe('the type name', () => {
  it('names a value that is absent as missing', () => {
    expect(describeType(undefined)).toBe('missing');
  });

  it('names the JSON type of a value', () => {
    expect(describeType(null)).toBe('null');
    expect(describeType([])).toBe('array');
    expect(describeType('a')).toBe('string');
    expect(describeType(1)).toBe('number');
    expect(describeType(true)).toBe('boolean');
    expect(describeType({})).toBe('object');
  });
});
