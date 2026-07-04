import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { AttemptStore } from '../../ai-triage/attempts/attempt-store';
import type { ClassificationAttempt } from '../../ai-triage/attempts/attempt-store';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { TaskRepository } from '../persistence/task.repository';
import { isTaskIdentifier } from '../task-identifier';
import { ListTaskClassificationsQuery } from './list-task-classifications.query';

@QueryHandler(ListTaskClassificationsQuery)
export class ListTaskClassificationsHandler implements IQueryHandler<
  ListTaskClassificationsQuery,
  readonly ClassificationAttempt[]
> {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly attempts: AttemptStore,
  ) {}

  async execute(query: ListTaskClassificationsQuery): Promise<readonly ClassificationAttempt[]> {
    if (!isTaskIdentifier(query.taskId)) {
      throw new TaskNotFoundError();
    }

    const task = await this.tasks.findById(query.ownerId, query.taskId);

    if (task === null) {
      throw new TaskNotFoundError();
    }

    return this.attempts.history(task.id);
  }
}
