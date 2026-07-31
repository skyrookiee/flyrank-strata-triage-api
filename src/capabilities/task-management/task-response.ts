import type { Task } from './domain/task';
import type { TaskCategory, TaskPriority, TaskStatus } from './domain/task-values';
import type { TaskPage } from './persistence/task.repository';

export interface TaskResponse {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
                                                                                  
  readonly done: boolean;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly dueAt: string | null;
  readonly completedAt: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function toTaskResponse(task: Task): TaskResponse {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    done: task.status === 'done',
    priority: task.priority,
    category: task.category,
    dueAt: task.dueAt === null ? null : task.dueAt.toISOString(),
    completedAt: task.completedAt === null ? null : task.completedAt.toISOString(),
    archivedAt: task.archivedAt === null ? null : task.archivedAt.toISOString(),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export interface TaskPageResponse {
  readonly items: readonly TaskResponse[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

export function toTaskPageResponse(page: TaskPage): TaskPageResponse {
  return {
    items: page.items.map(toTaskResponse),
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    totalPages: page.totalPages,
  };
}
