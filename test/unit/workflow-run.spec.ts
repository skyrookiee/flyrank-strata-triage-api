import { walkWorkflow } from '../../src/capabilities/task-management/domain/workflow-run';
import type { NodeDecision } from '../../src/capabilities/task-management/domain/workflow-run';
import type { WorkflowGraph } from '../../src/capabilities/task-management/domain/workflow-graph';
import type { WorkflowNode } from '../../src/capabilities/task-management/domain/workflow-graph';

const YES: NodeDecision = { answer: 'YES', failureReason: null, elapsedMs: 12, attempts: 1 };

const NO: NodeDecision = { answer: 'NO', failureReason: null, elapsedMs: 8, attempts: 1 };

function aGraph(): WorkflowGraph {
  return {
    nodes: [
      { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
      { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
    ],
  };
}

function askedOf(nodes: readonly WorkflowNode[]): string[] {
  return nodes.map((node) => node.id);
}

describe('the walk a run makes over a workflow', () => {
  it('follows the edge the YES answer selects', async () => {
    const asked: WorkflowNode[] = [];

    const steps = await walkWorkflow(aGraph(), (node) => {
      asked.push(node);

      return node.id === 'first' ? YES : NO;
    });

    expect(askedOf(asked)).toEqual(['first', 'second']);
    expect(steps.map((step) => step.nodeId)).toEqual(['first', 'second']);
    expect(steps[0]?.answer).toBe('YES');
  });

  it('follows the edge the NO answer selects', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'third' },
        { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
        { id: 'third', prompt: 'Is it a false alarm?', yes: null, no: null },
      ],
    };
    const asked: WorkflowNode[] = [];

    const steps = await walkWorkflow(graph, (node) => {
      asked.push(node);

      return NO;
    });

    expect(askedOf(asked)).toEqual(['first', 'third']);
    expect(steps[0]?.answer).toBe('NO');
    expect(steps).toHaveLength(2);
  });

  it('ends at a node with no outgoing edge', async () => {
    const steps = await walkWorkflow(aGraph(), () => YES);

    expect(steps).toHaveLength(2);
    expect(steps[1]?.nodeId).toBe('second');
    expect(steps[1]?.answer).toBe('YES');
    expect(steps[1]?.outcome).toBe('completed');
  });

  it('numbers the steps in the order they were executed', async () => {
    const steps = await walkWorkflow(aGraph(), () => YES);

    expect(steps.map((step) => step.position)).toEqual([1, 2]);
  });

  it('stops at the step whose decision failed and records the reason', async () => {
    const steps = await walkWorkflow(aGraph(), (node) =>
      node.id === 'first' ? YES : { answer: null, failureReason: 'ai_provider_timeout', elapsedMs: 40, attempts: 1 },
    );

    expect(steps).toHaveLength(2);
    expect(steps[1]?.outcome).toBe('failed');
    expect(steps[1]?.failureReason).toBe('ai_provider_timeout');
    expect(steps[1]?.answer).toBeNull();
    expect(steps[1]?.elapsedMs).toBe(40);
    expect(steps[1]?.attempts).toBe(1);
  });

  it('records the attempt count and the elapsed time of a step that succeeded', async () => {
    const steps = await walkWorkflow(aGraph(), () => YES);

    expect(steps[0]?.elapsedMs).toBe(12);
    expect(steps[0]?.attempts).toBe(1);
  });

  it('does not ask a node the walk already passed', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
      ],
    };
    const asked: WorkflowNode[] = [];

    await walkWorkflow(graph, (node) => {
      asked.push(node);

      return YES;
    });

    expect(askedOf(asked)).toEqual(['first', 'second']);
  });

  it('stops at the bound when the graph sends the walk in circles', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'first', prompt: 'Is this a defect?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Does it need a review?', yes: 'first', no: 'first' },
      ],
    };
    const asked: WorkflowNode[] = [];

    const steps = await walkWorkflow(graph, (node) => {
      asked.push(node);

      return YES;
    });

    expect(asked).toHaveLength(50);
    expect(steps).toHaveLength(51);
    expect(steps[50]?.position).toBe(51);
    expect(steps[50]?.outcome).toBe('failed');
    expect(steps[50]?.failureReason).toBe('step_limit_reached');
    expect(steps[50]?.attempts).toBe(0);
  });

  it('walks nothing when the graph holds no nodes', async () => {
    const steps = await walkWorkflow({ nodes: [] }, () => YES);

    expect(steps).toEqual([]);
  });
});
