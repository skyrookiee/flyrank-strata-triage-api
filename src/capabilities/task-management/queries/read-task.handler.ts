import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import type { Task } from '../domain/task';
import { TaskRepository } from '../persistence/task.repository';
import { isTaskIdentifier } from '../task-identifier';
import { ReadTaskQuery } from './read-task.query';

@QueryHandler(ReadTaskQuery)
export class ReadTaskHandler implements IQueryHandler<ReadTaskQuery, Task> {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(query: ReadTaskQuery): Promise<Task> {
    if (!isTaskIdentifier(query.taskId)) {
      throw new TaskNotFoundError();
    }

    const task = await this.tasks.findById(query.ownerId, query.taskId);

    if (task === null) {
      throw new TaskNotFoundError();
    }

    return task;
  }
}
