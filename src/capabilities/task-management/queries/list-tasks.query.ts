import { Query } from '@nestjs/cqrs';
import type { TaskPage } from '../persistence/task.repository';
import type { TaskListing } from '../persistence/task-statements';

export class ListTasksQuery extends Query<TaskPage> {
  constructor(
    public readonly ownerId: string,
    public readonly listing: TaskListing,
  ) {
    super();
  }
}
