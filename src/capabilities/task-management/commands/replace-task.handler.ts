import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import type { Task } from '../domain/task';
import type { TaskChange } from '../domain/task-rules';
import { TaskRepository } from '../persistence/task.repository';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { isTaskIdentifier } from '../task-identifier';
import { ReplaceTaskCommand } from './replace-task.command';

@CommandHandler(ReplaceTaskCommand)
export class ReplaceTaskHandler implements ICommandHandler<ReplaceTaskCommand, Task> {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(command: ReplaceTaskCommand): Promise<Task> {
    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const replacement = command.replacement;
    const changes: TaskChange[] = [
      { field: 'title', value: replacement.title },
      { field: 'description', value: replacement.description },
      { field: 'status', value: replacement.status },
      { field: 'priority', value: replacement.priority },
      { field: 'category', value: replacement.category },
      { field: 'dueAt', value: replacement.dueAt },
      { field: 'archived', value: replacement.archived },
    ];

    const replaced = await this.tasks.update(command.ownerId, command.taskId, changes);

    if (replaced === null) {
      throw new TaskNotFoundError();
    }

    return replaced;
  }
}
