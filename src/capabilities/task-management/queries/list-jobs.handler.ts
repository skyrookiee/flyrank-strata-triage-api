import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { JobRepository } from '../jobs/job.repository';
import type { JobPage } from '../jobs/job.repository';
import { ListJobsQuery } from './list-jobs.query';

@QueryHandler(ListJobsQuery)
export class ListJobsHandler implements IQueryHandler<ListJobsQuery, JobPage> {
  constructor(private readonly jobs: JobRepository) {}

  execute(query: ListJobsQuery): Promise<JobPage> {
    return this.jobs.list(query.ownerId, query.listing);
  }
}
