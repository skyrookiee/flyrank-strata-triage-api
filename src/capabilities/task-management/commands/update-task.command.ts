import { Command } from '@nestjs/cqrs';
import type { TaskChange } from '../domain/task-rules';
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
