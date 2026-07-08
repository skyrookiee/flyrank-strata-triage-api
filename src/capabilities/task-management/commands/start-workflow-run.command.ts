import { Command } from '@nestjs/cqrs';
import type { WorkflowRun } from '../domain/workflow-run';

export class StartWorkflowRunCommand extends Command<WorkflowRun> {
  constructor(
    public readonly ownerId: string,
    public readonly workflowId: string,
    public readonly taskId: string,
  ) {
    super();
  }
}
