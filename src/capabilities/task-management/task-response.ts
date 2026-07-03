import type { Task } from './domain/task';
import type { TaskCategory, TaskPriority, TaskStatus } from './domain/task-values';

export interface TaskResponse {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function toTaskResponse(task: Task): TaskResponse {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    category: task.category,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}
