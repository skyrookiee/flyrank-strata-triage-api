import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { AttemptStore } from '../../ai-triage/attempts/attempt-store';
import type { ClassificationAttempt } from '../../ai-triage/attempts/attempt-store';
import type { ClassificationOutcome } from '../../ai-triage/classification/classification-outcome';
import { TaskNotFoundError } from '../../service-runtime/errors/service-error';
import { applyClassification } from '../domain/apply-classification';
import { toTaskClassification } from '../domain/classification-values';
import type { Task } from '../domain/task';
import { TaskRepository } from './task.repository';

export interface ClassificationRecord {
  readonly attempt: ClassificationAttempt;
  readonly task: Task;
}

@Injectable()
export class ClassificationApplication {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly attempts: AttemptStore,
  ) {}

  async apply(
    ownerId: string,
    task: Task,
    outcome: ClassificationOutcome,
    now: Date,
    manager: EntityManager,
  ): Promise<ClassificationRecord> {
    const attempt = await this.attempts.record(task.id, outcome, manager);

    if (outcome.status === 'failed') {
      return { attempt, task };
    }

    const classified = applyClassification(task, toTaskClassification(outcome.result), now);
    const amended = await this.tasks.update(
      ownerId,
      task.id,
      [
        { field: 'category', value: classified.category },
        { field: 'priority', value: classified.priority },
      ],
      classified.updatedAt,
      manager,
    );

    if (amended === null) {
      throw new TaskNotFoundError();
    }

    return { attempt, task: amended };
  }
}
