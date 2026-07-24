import type { TaskCategory, TaskPriority, TaskStatus } from './task-values';

export interface Task {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly dueAt: Date | null;
  readonly completedAt: Date | null;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
