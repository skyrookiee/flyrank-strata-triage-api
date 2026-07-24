import type { Task } from '../domain/task';
import type { TaskCategory, TaskPriority, TaskStatus } from '../domain/task-values';

export const TASK_COLUMNS =
  'id, owner_id, title, description, status, priority, category, due_at, completed_at, archived_at, created_at, updated_at';

export interface TaskRow {
  readonly id: string;
  readonly owner_id: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly due_at: Date | null;
  readonly completed_at: Date | null;
  readonly archived_at: Date | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

export interface TaskValues {
  readonly owner_id: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly due_at: Date | null;
}

export function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    category: row.category,
    dueAt: row.due_at,
    completedAt: row.completed_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toValues(task: Task): TaskValues {
  return {
    owner_id: task.ownerId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    category: task.category,
    due_at: task.dueAt,
  };
}
