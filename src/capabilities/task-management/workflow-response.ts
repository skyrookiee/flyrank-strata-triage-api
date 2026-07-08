import type { Workflow } from './domain/workflow';
import type { WorkflowGraph } from './domain/workflow-graph';
import type { WorkflowPage } from './persistence/workflow.repository';

export interface WorkflowResponse {
  readonly id: string;
  readonly name: string;
  readonly graph: WorkflowGraph;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function toWorkflowResponse(workflow: Workflow): WorkflowResponse {
  return {
    id: workflow.id,
    name: workflow.name,
    graph: workflow.graph,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  };
}

export interface WorkflowPageResponse {
  readonly items: readonly WorkflowResponse[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

export function toWorkflowPageResponse(page: WorkflowPage): WorkflowPageResponse {
  return {
    items: page.items.map(toWorkflowResponse),
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    totalPages: page.totalPages,
  };
}
