import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { TaskChange } from '../domain/amend-task';
import {
  checkCategory,
  checkDescription,
  checkPriority,
  checkStatus,
  checkTitle,
  unknownFieldProblem,
} from '../domain/task-rules';
import type { TaskCategory, TaskPriority, TaskStatus } from '../domain/task-values';
import { TASK_COLUMNS } from './task-mapping';

export interface TaskStatement {
  readonly sql: string;
  readonly parameters: unknown[];
}

export interface TaskListing {
  readonly status?: TaskStatus | null;
  readonly category?: TaskCategory | null;
  readonly priority?: TaskPriority | null;
  readonly search?: string | null;
  readonly page: number;
  readonly pageSize: number;
}

export interface TaskListingStatements {
  readonly page: TaskStatement;
  readonly count: TaskStatement;
}

export const MAXIMUM_SEARCH_LENGTH = 200;

function escapeWildcards(term: string): string {
  return term.replace(/([\\%_])/g, '\\$1');
}

interface CheckedChange {
  readonly column: string;
  readonly value: unknown;
  readonly problem: ErrorDetail | null;
}

function checkChange(change: TaskChange): CheckedChange {
  switch (change.field) {
    case 'title': {
      const checked = checkTitle(change.value);
      return { column: 'title', value: checked.value, problem: checked.problem };
    }
    case 'description': {
      const checked = checkDescription(change.value);
      return { column: 'description', value: checked.value, problem: checked.problem };
    }
    case 'status': {
      const checked = checkStatus(change.value);
      return { column: 'status', value: checked.value, problem: checked.problem };
    }
    case 'priority': {
      const checked = checkPriority(change.value);
      return { column: 'priority', value: checked.value, problem: checked.problem };
    }
    case 'category': {
      const checked = checkCategory(change.value);
      return { column: 'category', value: checked.value, problem: checked.problem };
    }
    default:
      return { column: '', value: null, problem: unknownFieldProblem(change.field) };
  }
}

export function buildUpdateStatement(id: string, ownerId: string, changes: readonly TaskChange[]): TaskStatement {
  const problems: ErrorDetail[] = [];
  const assignments: string[] = [];
  const values: unknown[] = [];

  for (const change of changes) {
    const checked = checkChange(change);

    if (checked.problem !== null) {
      problems.push(checked.problem);
      continue;
    }

    values.push(checked.value);
    assignments.push(`${checked.column} = $${values.length + 2}`);
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  assignments.push(`updated_at = GREATEST(now(), updated_at + INTERVAL '1 millisecond')`);

  return {
    sql: `WITH amended AS (UPDATE tasks SET ${assignments.join(', ')} WHERE id = $1 AND owner_id = $2 RETURNING ${TASK_COLUMNS}) SELECT * FROM amended`,
    parameters: [id, ownerId, ...values],
  };
}

export function buildListingStatements(ownerId: string, listing: TaskListing): TaskListingStatements {
  const parameters: unknown[] = [ownerId];
  const predicates = ['owner_id = $1'];

  if (listing.status !== undefined && listing.status !== null) {
    parameters.push(listing.status);
    predicates.push(`status = $${parameters.length}`);
  }

  if (listing.category !== undefined && listing.category !== null) {
    parameters.push(listing.category);
    predicates.push(`category = $${parameters.length}`);
  }

  if (listing.priority !== undefined && listing.priority !== null) {
    parameters.push(listing.priority);
    predicates.push(`priority = $${parameters.length}`);
  }

  if (listing.search !== undefined && listing.search !== null && listing.search.length > 0) {
    parameters.push(`%${escapeWildcards(listing.search.slice(0, MAXIMUM_SEARCH_LENGTH))}%`);
    predicates.push(
      `(title ILIKE $${parameters.length} ESCAPE '\\' OR description ILIKE $${parameters.length} ESCAPE '\\')`,
    );
  }

  const where = predicates.join(' AND ');
  const pageSize = Math.max(1, listing.pageSize);
  const page = Math.max(1, listing.page);

  return {
    page: {
      sql: `SELECT ${TASK_COLUMNS} FROM tasks WHERE ${where} ORDER BY created_at DESC, id LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}`,
      parameters: [...parameters, pageSize, (page - 1) * pageSize],
    },
    count: {
      sql: `SELECT count(*) AS total FROM tasks WHERE ${where}`,
      parameters: [...parameters],
    },
  };
}
