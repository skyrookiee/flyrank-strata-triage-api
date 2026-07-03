import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import type { Task } from './task';
import {
  checkCategory,
  checkDescription,
  checkPriority,
  checkStatus,
  checkTitle,
  unknownFieldProblem,
} from './task-rules';

export interface TaskChange {
  readonly field: string;
  readonly value: string | null | undefined;
}

export function amendTask(task: Task, changes: readonly TaskChange[], now: Date): Task {
  const problems: ErrorDetail[] = [];
  let title = task.title;
  let description = task.description;
  let status = task.status;
  let priority = task.priority;
  let category = task.category;

  for (const change of changes) {
    switch (change.field) {
      case 'title': {
        const checked = checkTitle(change.value);
        if (checked.problem !== null) {
          problems.push(checked.problem);
        } else {
          title = checked.value;
        }
        break;
      }
      case 'description': {
        const checked = checkDescription(change.value);
        if (checked.problem !== null) {
          problems.push(checked.problem);
        } else {
          description = checked.value;
        }
        break;
      }
      case 'status': {
        const checked = checkStatus(change.value);
        if (checked.problem !== null) {
          problems.push(checked.problem);
        } else {
          status = checked.value;
        }
        break;
      }
      case 'priority': {
        const checked = checkPriority(change.value);
        if (checked.problem !== null) {
          problems.push(checked.problem);
        } else {
          priority = checked.value;
        }
        break;
      }
      case 'category': {
        const checked = checkCategory(change.value);
        if (checked.problem !== null) {
          problems.push(checked.problem);
        } else {
          category = checked.value;
        }
        break;
      }
      default:
        problems.push(unknownFieldProblem(change.field));
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  if (changes.length === 0) {
    return task;
  }

  return {
    ...task,
    title,
    description,
    status,
    priority,
    category,
    updatedAt: now,
  };
}
