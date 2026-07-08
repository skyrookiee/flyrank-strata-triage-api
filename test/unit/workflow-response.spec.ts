import type { Workflow } from '../../src/capabilities/task-management/domain/workflow';
import { toWorkflowPageResponse, toWorkflowResponse } from '../../src/capabilities/task-management/workflow-response';

function aWorkflow(overrides: Partial<Workflow> = {}): Workflow {
  return {
    id: 'a-workflow',
    ownerId: 'an-account',
    name: 'Triage a defect',
    graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] },
    createdAt: new Date('2026-10-26T10:00:00.000Z'),
    updatedAt: new Date('2026-10-26T11:00:00.000Z'),
    ...overrides,
  };
}

describe('the workflow representation', () => {
  it('carries exactly the five members the contract names', () => {
    const response = toWorkflowResponse(aWorkflow());

    expect(Object.keys(response).sort()).toEqual(['createdAt', 'graph', 'id', 'name', 'updatedAt']);
  });

  it('carries the name, the graph and the two moments', () => {
    const response = toWorkflowResponse(aWorkflow());

    expect(response.id).toBe('a-workflow');
    expect(response.name).toBe('Triage a defect');
    expect(response.graph).toEqual({ nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] });
    expect(response.createdAt).toBe('2026-10-26T10:00:00.000Z');
    expect(response.updatedAt).toBe('2026-10-26T11:00:00.000Z');
  });

  it('carries the graph whole, so that a caller can export it and replace it', () => {
    const graph = {
      nodes: [
        { id: 'first', prompt: 'Is it a defect?', yes: 'second', no: 'second' },
        { id: 'second', prompt: 'Does it need a review?', yes: null, no: null },
      ],
    };

    expect(toWorkflowResponse(aWorkflow({ graph })).graph).toEqual(graph);
  });

  it('carries no member that could disclose the owner', () => {
    const response = toWorkflowResponse(aWorkflow());

    expect(Object.keys(response)).not.toContain('ownerId');
  });
});

describe('the workflow page', () => {
  it('carries exactly the five members a page names', () => {
    const page = toWorkflowPageResponse({
      items: [aWorkflow()],
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });

    expect(Object.keys(page).sort()).toEqual(['items', 'page', 'pageSize', 'total', 'totalPages']);
  });

  it('carries its items through the same mapping a single workflow carries', () => {
    const page = toWorkflowPageResponse({
      items: [aWorkflow()],
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });

    expect(page.items[0]).toEqual(toWorkflowResponse(aWorkflow()));
  });
});
