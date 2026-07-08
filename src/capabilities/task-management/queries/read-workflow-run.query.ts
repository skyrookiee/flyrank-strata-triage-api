import { Query } from '@nestjs/cqrs';
import type { WorkflowRun } from '../domain/workflow-run';

export class ReadWorkflowRunQuery extends Query<WorkflowRun> {
  constructor(
    public readonly ownerId: string,
    public readonly workflowId: string,
    public readonly runId: string,
  ) {
    super();
  }
}
