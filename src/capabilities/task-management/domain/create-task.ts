import { randomUUID } from 'node:crypto';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { Task } from './task';
import type { TaskStatus } from './task-values';
import type { FieldCheck } from './task-rules';
import {
  checkCategory,
  checkDescription,
  checkDueAt,
  checkPriority,
  checkStatus,
  checkTitle,
  collectProblems,
} from './task-rules';

export interface TaskCreation {
  readonly ownerId: string;
  readonly title: string | undefined;
  readonly description?: string | null;
  readonly status?: string | null;
  readonly priority?: string | null;
  readonly category?: string | null;
  readonly dueAt?: string | null;
  readonly now: Date;
}

export function createTask(creation: TaskCreation): Task {
  const title = checkTitle(creation.title);
  const description = checkDescription(creation.description);
  const status: FieldCheck<TaskStatus> =
    creation.status === undefined || creation.status === null
      ? { value: 'open', problem: null }
      : checkStatus(creation.status);
  const priority = checkPriority(creation.priority);
  const category = checkCategory(creation.category);
  const dueAt = checkDueAt(creation.dueAt);

  const problems = collectProblems([title, description, status, priority, category, dueAt]);

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return {
    id: randomUUID(),
    ownerId: creation.ownerId,
    title: title.value,
    description: description.value,
    status: status.value,
    priority: priority.value,
    category: category.value,
    dueAt: dueAt.value,
    completedAt: status.value === 'done' ? creation.now : null,
    archivedAt: null,
    createdAt: creation.now,
    updatedAt: creation.now,
  };
}
