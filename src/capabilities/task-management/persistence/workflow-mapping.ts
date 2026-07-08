import type { Workflow } from '../domain/workflow';
import type { WorkflowGraph } from '../domain/workflow-graph';

export const WORKFLOW_COLUMNS = 'id, owner_id, name, graph, created_at, updated_at';

export interface WorkflowRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly graph: unknown;
  readonly created_at: Date | string;
  readonly updated_at: Date | string;
}

function aMoment(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function aGraph(value: unknown): WorkflowGraph {
  return value as WorkflowGraph;
}

export function toWorkflow(row: WorkflowRow): Workflow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    graph: aGraph(row.graph),
    createdAt: aMoment(row.created_at),
    updatedAt: aMoment(row.updated_at),
  };
}
