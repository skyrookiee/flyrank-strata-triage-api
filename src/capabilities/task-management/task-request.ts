import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import type { TaskChange } from './domain/amend-task';
import type { FieldCheck, TaskField } from './domain/task-rules';
import {
  TASK_FIELDS,
  checkCategory,
  checkDescription,
  checkPriority,
  checkStatus,
  checkTitle,
  collectProblems,
  unknownFieldProblem,
} from './domain/task-rules';
import type { TaskCategory, TaskPriority, TaskStatus } from './domain/task-values';
import type { TaskListing } from './persistence/task-statements';

export interface TaskCreationRequest {
  readonly title: string;
  readonly description: string | null;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
}

const DEFAULT_STATUS: TaskStatus = 'open';

const SERVICE_OWNED_MEMBERS = ['id', 'createdAt', 'updatedAt'] as const;

const FIELD_RULES: Record<TaskField, (value: string | null | undefined) => FieldCheck<unknown>> = {
  title: checkTitle,
  description: checkDescription,
  status: checkStatus,
  priority: checkPriority,
  category: checkCategory,
};

function isTaskField(member: string): member is TaskField {
  return (TASK_FIELDS as readonly string[]).includes(member);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function refusedMember(member: string, message: string): ErrorDetail {
  if ((SERVICE_OWNED_MEMBERS as readonly string[]).includes(member)) {
    return { field: member, message };
  }

  return unknownFieldProblem(member);
}

export function validateTaskCreation(body: unknown): TaskCreationRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isTaskField(member)) {
      problems.push(refusedMember(member, 'cannot be set'));
    }
  }

  const checks: FieldCheck<unknown>[] = [
    FIELD_RULES.title(body['title'] as string | undefined),
    FIELD_RULES.description(body['description'] as string | null | undefined),
    FIELD_RULES.priority(body['priority'] as string | null | undefined),
    FIELD_RULES.category(body['category'] as string | null | undefined),
  ];

  if (body['status'] !== undefined) {
    checks.push(FIELD_RULES.status(body['status'] as string | null));
  }

  problems.push(...collectProblems(checks));

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return {
    title: body['title'] as string,
    description: body['description'] === undefined ? '' : (body['description'] as string | null),
    status: body['status'] === undefined ? DEFAULT_STATUS : (body['status'] as TaskStatus),
    priority: body['priority'] === undefined ? null : (body['priority'] as TaskPriority | null),
    category: body['category'] === undefined ? null : (body['category'] as TaskCategory | null),
  };
}

export function validateTaskAmendment(body: unknown): TaskChange[] {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];
  const changes: TaskChange[] = [];
  const checks: FieldCheck<unknown>[] = [];

  for (const member of Object.keys(body)) {
    if (!isTaskField(member)) {
      problems.push(refusedMember(member, 'cannot be updated'));
      continue;
    }

    const value = body[member] as string | null | undefined;
    changes.push({ field: member, value });
    checks.push(FIELD_RULES[member](value));
  }

  problems.push(...collectProblems(checks));

  if (problems.length === 0 && changes.length === 0) {
    problems.push({ field: 'body', message: 'must name at least one updatable field' });
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return changes;
}

export const LISTING_PARAMETERS = ['status', 'category', 'priority', 'search', 'page', 'pageSize'] as const;

const DEFAULT_PAGE = 1;

const DEFAULT_PAGE_SIZE = 20;

const MAXIMUM_PAGE_SIZE = 100;

const WHOLE_NUMBER = /^[+-]?\d+$/;

function isListingParameter(name: string): boolean {
  return (LISTING_PARAMETERS as readonly string[]).includes(name);
}

function aSingleValue(query: Record<string, unknown>, name: string, problems: ErrorDetail[]): string | undefined {
  const raw = query[name];

  if (raw === undefined) {
    return undefined;
  }

  if (typeof raw !== 'string') {
    problems.push({ field: name, message: 'must be a single value' });
    return undefined;
  }

  return raw;
}

function aWholeNumber(raw: string): number | null {
  if (!WHOLE_NUMBER.test(raw)) {
    return null;
  }

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
}

function aFilter<T>(
  query: Record<string, unknown>,
  name: string,
  check: (value: string) => FieldCheck<T>,
  problems: ErrorDetail[],
): T | null {
  const raw = aSingleValue(query, name, problems);

  if (raw === undefined) {
    return null;
  }

  const checked = check(raw);

  if (checked.problem !== null) {
    problems.push(checked.problem);
    return null;
  }

  return checked.value;
}

function aNumber(
  query: Record<string, unknown>,
  name: string,
  minimum: number,
  maximum: number | null,
  problems: ErrorDetail[],
): number | null {
  const raw = aSingleValue(query, name, problems);

  if (raw === undefined) {
    return null;
  }

  const number = aWholeNumber(raw);

  if (number === null) {
    problems.push({ field: name, message: 'must be a whole number' });
    return null;
  }

  if (number < minimum) {
    problems.push({ field: name, message: `must be at least ${minimum}` });
    return null;
  }

  if (maximum !== null && number > maximum) {
    problems.push({ field: name, message: `must be at most ${maximum}` });
    return null;
  }

  return number;
}

export function parseTaskListing(query: unknown): TaskListing {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!isListingParameter(name)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const status = aFilter(query, 'status', checkStatus, problems);
  const category = aFilter(query, 'category', checkCategory, problems);
  const priority = aFilter(query, 'priority', checkPriority, problems);

  const searchValue = aSingleValue(query, 'search', problems);
  const search = searchValue === undefined ? null : searchValue;

  const page = aNumber(query, 'page', 1, null, problems) ?? DEFAULT_PAGE;
  const pageSize = aNumber(query, 'pageSize', 1, MAXIMUM_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { status, category, priority, search, page, pageSize };
}
