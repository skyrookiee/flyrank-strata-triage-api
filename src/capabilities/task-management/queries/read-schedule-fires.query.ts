import { Query } from '@nestjs/cqrs';
import type { ScheduleFire } from '../jobs/job-schedule';

export class ReadScheduleFiresQuery extends Query<readonly ScheduleFire[]> {
  constructor(
    public readonly ownerId: string,
    public readonly scheduleId: string,
  ) {
    super();
  }
}
