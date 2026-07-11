import { describeBrokenRules } from '../../src/capabilities/ai-triage/response/quarantine';

describe('the rules a broken answer is written down by', () => {
  it('names the field and the rule, and leaves the value out', () => {
    const rules = describeBrokenRules([
      { field: 'category', rule: 'must be one of the permitted category values', value: 'ui-polish' },
    ]);

    expect(rules).toEqual(['category must be one of the permitted category values']);
  });

  it('writes one rule for each broken rule', () => {
    const rules = describeBrokenRules([
      { field: 'category', rule: 'is required', value: 'missing' },
      { field: 'priority', rule: 'is required', value: 'missing' },
    ]);

    expect(rules).toEqual(['category is required', 'priority is required']);
  });

  it('does not name a member the schema does not allow', () => {
    const rules = describeBrokenRules([
      { field: 'SENTINEL-PROVIDER-PAYLOAD-4c71', rule: 'is not an allowed member', value: '1' },
    ]);

    expect(rules).toEqual(['an unknown member is not an allowed member']);
  });

  it('carries nothing of the value it leaves out', () => {
    const rules = describeBrokenRules([
      { field: 'reason', rule: 'must be a string of 1 to 500 characters', value: 'SENTINEL-PROVIDER-PAYLOAD-4c71' },
    ]);

    expect(rules.join(' ')).not.toContain('SENTINEL-PROVIDER-PAYLOAD-4c71');
  });
});
