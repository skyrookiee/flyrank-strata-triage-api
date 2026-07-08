import { Query } from '@nestjs/cqrs';
import type { Job } from '../jobs/job';

export class ReadJobQuery extends Query<Job> {
  constructor(
    public readonly ownerId: string,
    public readonly jobId: string,
  ) {
    super();
  }
}
