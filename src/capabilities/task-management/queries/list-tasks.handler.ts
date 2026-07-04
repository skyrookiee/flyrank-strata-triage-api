import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { TaskRepository } from '../persistence/task.repository';
import type { TaskPage } from '../persistence/task.repository';
import { ListTasksQuery } from './list-tasks.query';

@QueryHandler(ListTasksQuery)
export class ListTasksHandler implements IQueryHandler<ListTasksQuery, TaskPage> {
  constructor(private readonly tasks: TaskRepository) {}

  execute(query: ListTasksQuery): Promise<TaskPage> {
    return this.tasks.list(query.ownerId, query.listing);
  }
}
