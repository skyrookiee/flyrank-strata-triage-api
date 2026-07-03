import { Command } from '@nestjs/cqrs';
import type { Task } from '../domain/task';
import type { TaskCreationRequest } from '../task-request';

export class CreateTaskCommand extends Command<Task> {
  constructor(
    public readonly ownerId: string,
    public readonly creation: TaskCreationRequest,
  ) {
    super();
  }
}
