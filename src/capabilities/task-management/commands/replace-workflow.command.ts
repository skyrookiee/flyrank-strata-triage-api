import { Command } from '@nestjs/cqrs';
import type { Workflow } from '../domain/workflow';
import type { WorkflowRequest } from '../workflow-request';

export class ReplaceWorkflowCommand extends Command<Workflow> {
  constructor(
    public readonly ownerId: string,
    public readonly workflowId: string,
    public readonly request: WorkflowRequest,
  ) {
    super();
  }
}
