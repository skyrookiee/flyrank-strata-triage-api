import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { WorkflowRunNotFoundError } from '../../service-runtime/errors/service-error';
import type { WorkflowRun } from '../domain/workflow-run';
import { WorkflowRunRepository } from '../persistence/workflow-run.repository';
import { isWorkflowIdentifier } from '../workflow-identifier';
import { isWorkflowRunIdentifier } from '../workflow-run-identifier';
import { ReadWorkflowRunQuery } from './read-workflow-run.query';

@QueryHandler(ReadWorkflowRunQuery)
export class ReadWorkflowRunHandler implements IQueryHandler<ReadWorkflowRunQuery, WorkflowRun> {
  constructor(private readonly runs: WorkflowRunRepository) {}

  async execute(query: ReadWorkflowRunQuery): Promise<WorkflowRun> {
    if (!isWorkflowIdentifier(query.workflowId) || !isWorkflowRunIdentifier(query.runId)) {
      throw new WorkflowRunNotFoundError();
    }

    const run = await this.runs.findById(query.ownerId, query.workflowId, query.runId);

    if (run === null) {
      throw new WorkflowRunNotFoundError();
    }

    return run;
  }
}
