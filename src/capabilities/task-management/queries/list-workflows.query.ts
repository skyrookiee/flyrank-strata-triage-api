import { Query } from '@nestjs/cqrs';
import type { WorkflowPage } from '../persistence/workflow.repository';
import type { WorkflowListing } from '../workflow-request';

export class ListWorkflowsQuery extends Query<WorkflowPage> {
  constructor(
    public readonly ownerId: string,
    public readonly listing: WorkflowListing,
  ) {
    super();
  }
}
