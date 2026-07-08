import { readWorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import type { WorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

function fieldsOf(value: unknown): string[] {
  try {
    readWorkflowGraph(value);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return (error.details ?? []).map((detail) => detail.field).sort();
    }
    throw error;
  }
  throw new Error('the graph was accepted but a refusal was expected');
}

function aGraph(): WorkflowGraph {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

describe('the workflow graph', () => {
  it('accepts a graph of two nodes with their edges', () => {
    expect(readWorkflowGraph(aGraph())).toEqual(aGraph());
  });

  it('accepts a graph of one terminal node', () => {
    const graph = { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] };

    expect(readWorkflowGraph(graph)).toEqual(graph);
  });

  it('trims the identifiers and the prompts it accepts', () => {
    const graph = {
      nodes: [{ id: '  only  ', prompt: '  Is it done?  ', yes: null, no: null }],
    };

    expect(readWorkflowGraph(graph)).toEqual({
      nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }],
    });
  });

  it('refuses a graph that is not an object', () => {
    expect(fieldsOf('a graph')).toEqual(['graph']);
    expect(fieldsOf(null)).toEqual(['graph']);
    expect(fieldsOf([])).toEqual(['graph']);
  });

  it('refuses a graph whose nodes is not an array', () => {
    expect(fieldsOf({ nodes: 'two' })).toEqual(['nodes']);
    expect(fieldsOf({})).toEqual(['nodes']);
  });

  it('refuses a graph with no nodes', () => {
    expect(fieldsOf({ nodes: [] })).toEqual(['nodes']);
  });

  it('refuses a graph with more than fifty nodes', () => {
    const nodes = Array.from({ length: 51 }, (_unused, index) => ({
      id: `node-${index}`,
      prompt: 'Is it done?',
      yes: null,
      no: null,
    }));

    expect(fieldsOf({ nodes })).toEqual(['nodes']);
  });

  it('refuses a node that is not an object', () => {
    expect(fieldsOf({ nodes: ['first'] })).toEqual(['nodes[0]']);
  });

  it('refuses a node with no identifier', () => {
    expect(fieldsOf({ nodes: [{ prompt: 'Is it done?', yes: null, no: null }] })).toEqual(['nodes[0].id']);
  });

  it('refuses a node whose identifier is blank', () => {
    expect(fieldsOf({ nodes: [{ id: '  ', prompt: 'Is it done?', yes: null, no: null }] })).toEqual(['nodes[0].id']);
  });

  it('refuses a node whose identifier is longer than sixty-four characters', () => {
    expect(fieldsOf({ nodes: [{ id: 'x'.repeat(65), prompt: 'Is it done?', yes: null, no: null }] })).toEqual([
      'nodes[0].id',
    ]);
  });

  it('refuses two nodes that share an identifier', () => {
    const nodes = [
      { id: 'same', prompt: 'Is it done?', yes: null, no: null },
      { id: 'same', prompt: 'Is it really done?', yes: null, no: null },
    ];

    expect(fieldsOf({ nodes })).toEqual(['nodes[1].id']);
  });

  it('refuses a node with no prompt', () => {
    expect(fieldsOf({ nodes: [{ id: 'only', yes: null, no: null }] })).toEqual(['nodes[0].prompt']);
  });

  it('refuses a node whose prompt is blank', () => {
    expect(fieldsOf({ nodes: [{ id: 'only', prompt: '   ', yes: null, no: null }] })).toEqual(['nodes[0].prompt']);
  });

  it('refuses a node whose prompt is longer than five hundred characters', () => {
    expect(fieldsOf({ nodes: [{ id: 'only', prompt: 'x'.repeat(501), yes: null, no: null }] })).toEqual([
      'nodes[0].prompt',
    ]);
  });

  it('refuses an edge that names a node the graph does not hold', () => {
    const nodes = [
      { id: 'first', prompt: 'Is it a defect?', yes: 'elsewhere', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ];

    expect(fieldsOf({ nodes })).toEqual(['nodes[0].yes']);
  });

  it('refuses a node that carries one edge and not the other', () => {
    const nodes = [
      { id: 'first', prompt: 'Is it a defect?', yes: 'second', no: null },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ];

    expect(fieldsOf({ nodes })).toEqual(['nodes[0]']);
  });

  it('refuses a graph in which every node leads onwards', () => {
    const nodes = [
      { id: 'first', prompt: 'Is it a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: 'first', no: 'first' },
    ];

    expect(fieldsOf({ nodes })).toEqual(['nodes']);
  });

  it('refuses a member the graph does not have', () => {
    expect(fieldsOf({ nodes: [], owner: 'someone' })).toEqual(['nodes', 'owner']);
  });

  it('refuses a member the node does not have', () => {
    const nodes = [{ id: 'only', prompt: 'Is it done?', yes: null, no: null, weight: 3 }];

    expect(fieldsOf({ nodes })).toEqual(['nodes[0].weight']);
  });

  it('names every offending member in one refusal', () => {
    const nodes = [
      { id: 'first', prompt: 'Is it a defect?', yes: 'elsewhere', no: null },
      { id: '', prompt: 'Does it need a review?', yes: null, no: null },
    ];

    expect(fieldsOf({ nodes })).toEqual(['nodes', 'nodes[0]', 'nodes[0].yes', 'nodes[1].id']);
  });
});
