import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { DueFilter, TaskChange, TaskField, TaskSort } from '../domain/task-rules';
import { AMENDMENT_RULES, isTaskAmendmentField, unknownFieldProblem } from '../domain/task-rules';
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
  readonly due?: DueFilter | null;
  readonly archived?: boolean | null;
  readonly search?: string | null;
  readonly sort?: TaskSort | null;
  readonly page: number;
  readonly pageSize: number;
}

export interface TaskListingStatements {
  readonly page: TaskStatement;
  readonly count: TaskStatement;
}

export const MAXIMUM_SEARCH_LENGTH = 200;

   
                                                       
  
                                                                           
                    
   
function duePredicate(due: DueFilter): string {
  if (due === 'overdue') {
    return `(due_at IS NOT NULL AND due_at < now() AND status <> 'done')`;
  }

  if (due === 'upcoming') {
    return `(due_at IS NOT NULL AND due_at >= now() AND status <> 'done')`;
  }

  return 'due_at IS NULL';
}

function escapeWildcards(term: string): string {
  return term.replace(/([\\%_])/g, '\\$1');
}

const COLUMN_OF: Record<TaskField, string> = {
  title: 'title',
  description: 'description',
  status: 'status',
  priority: 'priority',
  category: 'category',
  dueAt: 'due_at',
};

export function buildUpdateStatement(id: string, ownerId: string, changes: readonly TaskChange[]): TaskStatement {
  const problems: ErrorDetail[] = [];
  const assignments: string[] = [];
  const values: unknown[] = [];

  for (const change of changes) {
    if (!isTaskAmendmentField(change.field)) {
      problems.push(unknownFieldProblem(change.field));
      continue;
    }

    const checked = AMENDMENT_RULES[change.field](change.value);

    if (checked.problem !== null) {
      problems.push(checked.problem);
      continue;
    }

    if (change.field === 'archived') {
      assignments.push(checked.value === true ? 'archived_at = now()' : 'archived_at = NULL');
      continue;
    }

    values.push(checked.value);
    assignments.push(`${COLUMN_OF[change.field]} = $${values.length + 2}`);

    if (change.field === 'status') {
      assignments.push(checked.value === 'done' ? 'completed_at = now()' : 'completed_at = NULL');
    }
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

   
                               
  
                                                                           
                                                                         
                                                                            
                                                                            
                              
   
function orderOf(sort: TaskSort | null | undefined): string {
  if (sort === 'due') {
    return 'due_at ASC NULLS LAST, created_at DESC, id';
  }

  return 'created_at DESC, id';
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

  if (listing.due !== undefined && listing.due !== null) {
    predicates.push(duePredicate(listing.due));
  }

                                                                              
                                                                             
  predicates.push(listing.archived === true ? 'archived_at IS NOT NULL' : 'archived_at IS NULL');

  if (listing.search !== undefined && listing.search !== null && listing.search.length > 0) {
    parameters.push(`%${escapeWildcards(listing.search.slice(0, MAXIMUM_SEARCH_LENGTH))}%`);
    predicates.push(
      `(title ILIKE $${parameters.length} ESCAPE '\\' OR description ILIKE $${parameters.length} ESCAPE '\\')`,
    );
  }

  const where = predicates.join(' AND ');
  const pageSize = Math.max(1, listing.pageSize);
  const page = Math.max(1, listing.page);
  const order = orderOf(listing.sort);

  return {
    page: {
      sql: `SELECT ${TASK_COLUMNS} FROM tasks WHERE ${where} ORDER BY ${order} LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}`,
      parameters: [...parameters, pageSize, (page - 1) * pageSize],
    },
    count: {
      sql: `SELECT count(*) AS total FROM tasks WHERE ${where}`,
      parameters: [...parameters],
    },
  };
}
