import { Query } from '@nestjs/cqrs';
import type { Schedule } from '../jobs/job-schedule';

export class ListSchedulesQuery extends Query<readonly Schedule[]> {
  constructor(public readonly ownerId: string) {
    super();
  }
}
