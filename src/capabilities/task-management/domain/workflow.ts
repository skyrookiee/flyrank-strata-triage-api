import type { WorkflowGraph } from './workflow-graph';

export interface Workflow {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly graph: WorkflowGraph;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
