import { Command } from '@nestjs/cqrs';
import type { TaskChange } from '../domain/amend-task';
import type { Task } from '../domain/task';

export class UpdateTaskCommand extends Command<Task> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
    public readonly changes: readonly TaskChange[],
  ) {
    super();
  }
}
