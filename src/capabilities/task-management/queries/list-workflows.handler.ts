import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { WorkflowRepository } from '../persistence/workflow.repository';
import type { WorkflowPage } from '../persistence/workflow.repository';
import { ListWorkflowsQuery } from './list-workflows.query';

@QueryHandler(ListWorkflowsQuery)
export class ListWorkflowsHandler implements IQueryHandler<ListWorkflowsQuery, WorkflowPage> {
  constructor(private readonly workflows: WorkflowRepository) {}

  async execute(query: ListWorkflowsQuery): Promise<WorkflowPage> {
    return this.workflows.list(query.ownerId, query.listing);
  }
}
