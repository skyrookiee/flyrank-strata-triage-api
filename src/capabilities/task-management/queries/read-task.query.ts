import { Query } from '@nestjs/cqrs';
import type { Task } from '../domain/task';

export class ReadTaskQuery extends Query<Task> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
  ) {
    super();
  }
}
