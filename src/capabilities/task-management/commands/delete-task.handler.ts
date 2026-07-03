import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { TaskRepository } from '../persistence/task.repository';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { isTaskIdentifier } from '../task-identifier';
import { DeleteTaskCommand } from './delete-task.command';

@CommandHandler(DeleteTaskCommand)
export class DeleteTaskHandler implements ICommandHandler<DeleteTaskCommand, number> {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(command: DeleteTaskCommand): Promise<number> {
    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const removed = await this.tasks.delete(command.ownerId, command.taskId);

    if (removed === 0) {
      throw new TaskNotFoundError();
    }

    return removed;
  }
}
