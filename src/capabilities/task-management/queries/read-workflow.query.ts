import { Query } from '@nestjs/cqrs';
import type { Workflow } from '../domain/workflow';

export class ReadWorkflowQuery extends Query<Workflow> {
  constructor(
    public readonly ownerId: string,
    public readonly workflowId: string,
  ) {
    super();
  }
}
