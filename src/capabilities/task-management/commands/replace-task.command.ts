import { Command } from '@nestjs/cqrs';
import type { Task } from '../domain/task';
import type { TaskReplacementRequest } from '../task-request';

export class ReplaceTaskCommand extends Command<Task> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
    public readonly replacement: TaskReplacementRequest,
  ) {
    super();
  }
}
