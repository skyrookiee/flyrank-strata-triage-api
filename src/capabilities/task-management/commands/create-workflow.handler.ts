import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import type { Workflow } from '../domain/workflow';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { CreateWorkflowCommand } from './create-workflow.command';

@CommandHandler(CreateWorkflowCommand)
export class CreateWorkflowHandler implements ICommandHandler<CreateWorkflowCommand, Workflow> {
  constructor(private readonly workflows: WorkflowRepository) {}

  async execute(command: CreateWorkflowCommand): Promise<Workflow> {
    return this.workflows.insert(command.ownerId, command.request.name, command.request.graph);
  }
}
