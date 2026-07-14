import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import type { TaskCategory, TaskPriority, TaskStatus } from './task-values';
import { TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES } from './task-values';

export const MAXIMUM_TITLE_LENGTH = 200;
export const MAXIMUM_DESCRIPTION_LENGTH = 4000;

export const TASK_FIELDS = ['title', 'description', 'status', 'priority', 'category'] as const;
export type TaskField = (typeof TASK_FIELDS)[number];

export function isTaskField(member: string): member is TaskField {
  return (TASK_FIELDS as readonly string[]).includes(member);
}

export interface TaskChange {
  readonly field: string;
  readonly value: string | null | undefined;
}

export interface FieldCheck<T> {
  readonly value: T;
  readonly problem: ErrorDetail | null;
}

function isMember<T extends string>(value: string, permitted: readonly T[]): value is T {
  return (permitted as readonly string[]).includes(value);
}

export function checkTitle(value: string | null | undefined): FieldCheck<string> {
  if (typeof value !== 'string') {
    return { value: '', problem: { field: 'title', message: 'must not be blank' } };
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return { value: '', problem: { field: 'title', message: 'must not be blank' } };
  }

  if (trimmed.length > MAXIMUM_TITLE_LENGTH) {
    return {
      value: '',
      problem: { field: 'title', message: `must be at most ${MAXIMUM_TITLE_LENGTH} characters` },
    };
  }

  return { value: trimmed, problem: null };
}

export function checkDescription(value: string | null | undefined): FieldCheck<string> {
  if (value === undefined || value === null) {
    return { value: '', problem: null };
  }

  if (typeof value !== 'string') {
    return { value: '', problem: { field: 'description', message: 'must be a string' } };
  }

  if (value.length > MAXIMUM_DESCRIPTION_LENGTH) {
    return {
      value: '',
      problem: { field: 'description', message: `must be at most ${MAXIMUM_DESCRIPTION_LENGTH} characters` },
    };
  }

  return { value, problem: null };
}

export function checkStatus(value: string | null | undefined): FieldCheck<TaskStatus> {
  if (typeof value === 'string' && isMember(value, TASK_STATUSES)) {
    return { value, problem: null };
  }

  return {
    value: 'open',
    problem: { field: 'status', message: `must be one of: ${TASK_STATUSES.join(', ')}` },
  };
}

export function checkPriority(value: string | null | undefined): FieldCheck<TaskPriority | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value !== 'string' || !isMember(value, TASK_PRIORITIES)) {
    return {
      value: null,
      problem: { field: 'priority', message: `must be one of: ${TASK_PRIORITIES.join(', ')}` },
    };
  }

  return { value, problem: null };
}

export function checkCategory(value: string | null | undefined): FieldCheck<TaskCategory | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value !== 'string' || !isMember(value, TASK_CATEGORIES)) {
    return {
      value: null,
      problem: { field: 'category', message: `must be one of: ${TASK_CATEGORIES.join(', ')}` },
    };
  }

  return { value, problem: null };
}

export function unknownFieldProblem(field: string): ErrorDetail {
  return { field, message: 'is not a field of a task' };
}

export const FIELD_RULES = {
  title: checkTitle,
  description: checkDescription,
  status: checkStatus,
  priority: checkPriority,
  category: checkCategory,
} as const satisfies Record<TaskField, (value: string | null | undefined) => FieldCheck<unknown>>;

export function collectProblems(checks: readonly FieldCheck<unknown>[]): ErrorDetail[] {
  return checks.flatMap((check) => (check.problem === null ? [] : [check.problem]));
}
