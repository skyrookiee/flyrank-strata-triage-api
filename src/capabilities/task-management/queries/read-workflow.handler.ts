import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { WorkflowNotFoundError } from '../../service-runtime/errors/service-error';
import type { Workflow } from '../domain/workflow';
import { WorkflowRepository } from '../persistence/workflow.repository';
import { isWorkflowIdentifier } from '../workflow-identifier';
import { ReadWorkflowQuery } from './read-workflow.query';

@QueryHandler(ReadWorkflowQuery)
export class ReadWorkflowHandler implements IQueryHandler<ReadWorkflowQuery, Workflow> {
  constructor(private readonly workflows: WorkflowRepository) {}

  async execute(query: ReadWorkflowQuery): Promise<Workflow> {
    if (!isWorkflowIdentifier(query.workflowId)) {
      throw new WorkflowNotFoundError();
    }

    const workflow = await this.workflows.findById(query.ownerId, query.workflowId);

    if (workflow === null) {
      throw new WorkflowNotFoundError();
    }

    return workflow;
  }
}
