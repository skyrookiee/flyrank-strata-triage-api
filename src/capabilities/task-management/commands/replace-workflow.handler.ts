import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { WorkflowNotFoundError } from '../../service-runtime/errors/service-error';
import type { Workflow } from '../domain/workflow';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { isWorkflowIdentifier } from '../workflow-identifier';
import { ReplaceWorkflowCommand } from './replace-workflow.command';

@CommandHandler(ReplaceWorkflowCommand)
export class ReplaceWorkflowHandler implements ICommandHandler<ReplaceWorkflowCommand, Workflow> {
  constructor(private readonly workflows: WorkflowRepository) {}

  async execute(command: ReplaceWorkflowCommand): Promise<Workflow> {
    if (!isWorkflowIdentifier(command.workflowId)) {
      throw new WorkflowNotFoundError();
    }

    const replaced = await this.workflows.replace(
      command.ownerId,
      command.workflowId,
      command.request.name,
      command.request.graph,
    );

    if (replaced === null) {
      throw new WorkflowNotFoundError();
    }

    return replaced;
  }
}
