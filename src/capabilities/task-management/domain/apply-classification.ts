import type { Task } from './task';
import type { TaskCategory, TaskPriority } from './task-values';

export interface ClassificationOutcome {
  readonly category: TaskCategory;
  readonly priority: TaskPriority;
}

export function applyClassification(task: Task, classification: ClassificationOutcome, now: Date): Task {
  return {
    ...task,
    category: classification.category,
    priority: classification.priority,
    updatedAt: now,
  };
}
