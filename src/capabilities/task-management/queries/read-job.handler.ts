import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { JobNotFoundError } from '../../service-runtime/errors/service-error';
import { isJobIdentifier } from '../jobs/job-identifier';
import { JobRepository } from '../jobs/job.repository';
import type { Job } from '../jobs/job';
import { ReadJobQuery } from './read-job.query';

@QueryHandler(ReadJobQuery)
export class ReadJobHandler implements IQueryHandler<ReadJobQuery, Job> {
  constructor(private readonly jobs: JobRepository) {}

  async execute(query: ReadJobQuery): Promise<Job> {
    if (!isJobIdentifier(query.jobId)) {
      throw new JobNotFoundError();
    }

    const job = await this.jobs.findById(query.ownerId, query.jobId);

    if (job === null) {
      throw new JobNotFoundError();
    }

    return job;
  }
}
