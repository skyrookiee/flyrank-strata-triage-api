import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { isPlainObject } from '../service-runtime/plain-object';
import { refusedServiceOwnedMember } from '../service-runtime/members';
import { isOneOf } from '../service-runtime/names';
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  MAXIMUM_PAGE_SIZE,
  aNumber,
  aSingleValue,
} from '../service-runtime/parameters';
import type { TaskChange, TaskValue } from './domain/task-rules';
import type { FieldCheck } from './domain/task-rules';
import {
  AMENDMENT_RULES,
  FIELD_RULES,
  LISTING_RULES,
  collectProblems,
  isTaskAmendmentField,
  isTaskField,
  unknownFieldProblem,
} from './domain/task-rules';
import type { TaskCategory, TaskPriority, TaskStatus } from './domain/task-values';
import type { TaskListing } from './persistence/task-statements';

export interface TaskReplacementRequest extends TaskCreationRequest {
  readonly archived: boolean;
}

export interface TaskCreationRequest {
  readonly title: string;
  readonly description: string | null;
  readonly status: TaskStatus;
  readonly priority: TaskPriority | null;
  readonly category: TaskCategory | null;
  readonly dueAt: string | null;
}

const DEFAULT_STATUS: TaskStatus = 'open';

function refusedMember(member: string, message: string): ErrorDetail {
  return refusedServiceOwnedMember(member, message) ?? unknownFieldProblem(member);
}

export function validateTaskCreation(body: unknown): TaskCreationRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (member !== 'done' && !isTaskField(member)) {
      problems.push(refusedMember(member, 'cannot be set'));
    }
  }

  const done = body['done'];

  if (done !== undefined && typeof done !== 'boolean') {
    problems.push({ field: 'done', message: 'must be true or false' });
  }

  const dueAt = FIELD_RULES.dueAt(body['dueAt'] as TaskValue);
  const checks: FieldCheck<unknown>[] = [
    FIELD_RULES.title(body['title'] as TaskValue),
    FIELD_RULES.description(body['description'] as TaskValue),
    FIELD_RULES.priority(body['priority'] as TaskValue),
    FIELD_RULES.category(body['category'] as TaskValue),
    dueAt,
  ];

  if (body['status'] !== undefined) {
    checks.push(FIELD_RULES.status(body['status'] as string | null));
  }

  problems.push(...collectProblems(checks));

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  const status: TaskStatus =
    body['status'] === undefined
      ? done === true
        ? 'done'
        : done === false
          ? 'open'
          : DEFAULT_STATUS
      : (body['status'] as TaskStatus);

  return {
    title: body['title'] as string,
    description: body['description'] === undefined ? '' : (body['description'] as string | null),
    status,
    priority: body['priority'] === undefined ? null : (body['priority'] as TaskPriority | null),
    category: body['category'] === undefined ? null : (body['category'] as TaskCategory | null),
    dueAt: dueAt.value === null ? null : dueAt.value.toISOString(),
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
    if (member === 'done') {
      const done = body['done'];

      if (typeof done !== 'boolean') {
        problems.push({ field: 'done', message: 'must be true or false' });
        continue;
      }

      if (body['status'] === undefined) {
        changes.push({ field: 'status', value: done ? 'done' : 'open' });
      }

      continue;
    }

    if (!isTaskAmendmentField(member)) {
      problems.push(refusedMember(member, 'cannot be updated'));
      continue;
    }

    const value = body[member] as TaskValue;
    changes.push({ field: member, value });
    checks.push(AMENDMENT_RULES[member](value));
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

export function validateTaskReplacement(body: unknown): TaskReplacementRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const { archived, ...rest } = body;
  const problems: ErrorDetail[] = [];

  if (archived !== undefined && typeof archived !== 'boolean') {
    problems.push({ field: 'archived', message: 'must be true or false' });
  }

  let creation: TaskCreationRequest;

  try {
    creation = validateTaskCreation(rest);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      problems.push(...(error.details ?? []));
      creation = {
        title: '',
        description: '',
        status: DEFAULT_STATUS,
        priority: null,
        category: null,
        dueAt: null,
      };
    } else {
      throw error;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { ...creation, archived: archived === true };
}

export const LISTING_PARAMETERS = [
  'status',
  'category',
  'priority',
  'due',
  'archived',
  'search',
  'sort',
  'page',
  'pageSize',
] as const;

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

export function parseTaskListing(query: unknown): TaskListing {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!isOneOf(name, LISTING_PARAMETERS)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const status = aFilter(query, 'status', FIELD_RULES.status, problems);
  const category = aFilter(query, 'category', FIELD_RULES.category, problems);
  const priority = aFilter(query, 'priority', FIELD_RULES.priority, problems);
  const due = aFilter(query, 'due', LISTING_RULES.due, problems);
  const archived = aFilter(query, 'archived', LISTING_RULES.archived, problems);
  const sort = aFilter(query, 'sort', LISTING_RULES.sort, problems);

  const searchValue = aSingleValue(query, 'search', problems);
  const search = searchValue === undefined ? null : searchValue;

  const page = aNumber(query, 'page', 1, null, problems) ?? DEFAULT_PAGE;
  const pageSize = aNumber(query, 'pageSize', 1, MAXIMUM_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { status, category, priority, due, archived, search, sort, page, pageSize };
}
