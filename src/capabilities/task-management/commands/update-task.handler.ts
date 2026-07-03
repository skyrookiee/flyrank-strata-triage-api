import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import type { Task } from '../domain/task';
import { TaskRepository } from '../persistence/task.repository';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { isTaskIdentifier } from '../task-identifier';
import { UpdateTaskCommand } from './update-task.command';

@CommandHandler(UpdateTaskCommand)
export class UpdateTaskHandler implements ICommandHandler<UpdateTaskCommand, Task> {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(command: UpdateTaskCommand): Promise<Task> {
    if (!isTaskIdentifier(command.taskId)) {
      throw new TaskNotFoundError();
    }

    const amended = await this.tasks.update(command.ownerId, command.taskId, command.changes, new Date());

    if (amended === null) {
      throw new TaskNotFoundError();
    }

    return amended;
  }
}
