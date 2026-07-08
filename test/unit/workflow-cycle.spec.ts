import { cycleIn } from '../../src/capabilities/task-management/domain/workflow-cycle';
import type { WorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';

describe('the cycle a workflow graph holds', () => {
  it('finds no cycle in a graph that ends', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
      ],
    };

    expect(cycleIn(graph)).toBeNull();
  });

  it('finds the cycle two nodes make between them', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Does it need a review?', yes: 'first', no: 'first' },
      ],
    };

    expect(cycleIn(graph)).toEqual(['first', 'second']);
  });

  it('finds a node that leads back to itself', () => {
    const graph: WorkflowGraph = {
      nodes: [{ id: 'only', prompt: 'Is it done?', yes: 'only', no: 'only' }],
    };

    expect(cycleIn(graph)).toEqual(['only']);
  });

  it('finds the cycle behind a node a run can reach', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is it done?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Is it a defect?', yes: 'third', no: 'third' },
        { id: 'third', prompt: 'Does it need a review?', yes: 'second', no: 'second' },
      ],
    };

    expect(cycleIn(graph)).toEqual(['second', 'third']);
  });

  it('finds no cycle in a part of the graph a run cannot reach', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is it done?', yes: null, no: null },
        { id: 'second', prompt: 'Is it a defect?', yes: 'third', no: 'third' },
        { id: 'third', prompt: 'Does it need a review?', yes: 'second', no: 'second' },
      ],
    };

    expect(cycleIn(graph)).toBeNull();
  });

  it('finds no cycle in a graph with no nodes', () => {
    expect(cycleIn({ nodes: [] })).toBeNull();
  });
});
