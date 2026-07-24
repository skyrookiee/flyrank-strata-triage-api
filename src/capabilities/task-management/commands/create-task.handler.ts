import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import type { Task } from '../domain/task';
import { TaskRepository } from '../persistence/task.repository';
import { CreateTaskCommand } from './create-task.command';

@CommandHandler(CreateTaskCommand)
export class CreateTaskHandler implements ICommandHandler<CreateTaskCommand, Task> {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(command: CreateTaskCommand): Promise<Task> {
    return this.tasks.insert({
      ownerId: command.ownerId,
      title: command.creation.title,
      description: command.creation.description,
      status: command.creation.status,
      priority: command.creation.priority,
      category: command.creation.category,
      dueAt: command.creation.dueAt,
      now: new Date(),
    });
  }
}
