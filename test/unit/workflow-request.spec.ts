import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { parseWorkflowListing, validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';

function fieldsOf(body: unknown): string[] {
  try {
    validateWorkflowRequest(body);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return (error.details ?? []).map((detail) => detail.field).sort();
    }
    throw error;
  }
  throw new Error('the workflow was accepted but a refusal was expected');
}

function aGraph(): unknown {
  return { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] };
}

describe('the workflow request', () => {
  it('accepts a name and a graph', () => {
    expect(validateWorkflowRequest({ name: 'Triage a defect', graph: aGraph() })).toEqual({
      name: 'Triage a defect',
      graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] },
    });
  });

  it('trims the name it accepts', () => {
    expect(validateWorkflowRequest({ name: '  Triage a defect  ', graph: aGraph() }).name).toBe('Triage a defect');
  });

  it('refuses a body that is not an object', () => {
    expect(fieldsOf('a workflow')).toEqual(['body']);
    expect(fieldsOf(null)).toEqual(['body']);
    expect(fieldsOf([])).toEqual(['body']);
  });

  it('refuses a body with no name', () => {
    expect(fieldsOf({ graph: aGraph() })).toEqual(['name']);
  });

  it('refuses a name that is blank', () => {
    expect(fieldsOf({ name: '   ', graph: aGraph() })).toEqual(['name']);
  });

  it('refuses a name of more than two hundred characters', () => {
    expect(fieldsOf({ name: 'x'.repeat(201), graph: aGraph() })).toEqual(['name']);
  });

  it('refuses a body with no graph', () => {
    expect(fieldsOf({ name: 'Triage a defect' })).toEqual(['graph']);
  });

  it('refuses a member the workflow does not have', () => {
    expect(fieldsOf({ name: 'Triage a defect', graph: aGraph(), owner: 'someone' })).toEqual(['owner']);
  });

  it('refuses a member the service owns', () => {
    expect(fieldsOf({ name: 'Triage a defect', graph: aGraph(), id: 'a-workflow' })).toEqual(['id']);
  });

  it('names the name and the graph in one refusal', () => {
    expect(fieldsOf({ name: '', graph: { nodes: [] } })).toEqual(['name', 'nodes']);
  });
});

describe('the workflow listing', () => {
  it('serves the first page of twenty when the caller names none', () => {
    expect(parseWorkflowListing({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('serves the page and the size the caller asked for', () => {
    expect(parseWorkflowListing({ page: '3', pageSize: '5' })).toEqual({ page: 3, pageSize: 5 });
  });

  it('refuses a parameter the listing does not accept', () => {
    expect(() => parseWorkflowListing({ status: 'open' })).toThrow(ValidationFailedError);
  });

  it('refuses a page that is not a whole number', () => {
    expect(() => parseWorkflowListing({ page: 'first' })).toThrow(ValidationFailedError);
  });

  it('refuses a page below one', () => {
    expect(() => parseWorkflowListing({ page: '0' })).toThrow(ValidationFailedError);
  });

  it('refuses a page size above its maximum', () => {
    expect(() => parseWorkflowListing({ pageSize: '101' })).toThrow(ValidationFailedError);
  });
});
