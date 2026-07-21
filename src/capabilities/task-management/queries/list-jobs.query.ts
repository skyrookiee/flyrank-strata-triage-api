import { Query } from '@nestjs/cqrs';
import type { JobPage } from '../jobs/job.repository';
import type { JobListing } from '../jobs/job-listing';

export class ListJobsQuery extends Query<JobPage> {
  constructor(
    public readonly ownerId: string,
    public readonly listing: JobListing,
  ) {
    super();
  }
}
