import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { isOneOf } from '../../service-runtime/names';
import type { TaskCategory, TaskPriority, TaskStatus } from './task-values';
import { TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES } from './task-values';

export const MAXIMUM_TITLE_LENGTH = 200;
export const MAXIMUM_DESCRIPTION_LENGTH = 4000;

export const TASK_FIELDS = ['title', 'description', 'status', 'priority', 'category', 'dueAt'] as const;
export type TaskField = (typeof TASK_FIELDS)[number];

   
                                              
  
                                                                             
                                           
   
export const TASK_AMENDMENT_FIELDS = [...TASK_FIELDS, 'archived'] as const;
export type TaskAmendmentField = (typeof TASK_AMENDMENT_FIELDS)[number];

export type TaskValue = string | boolean | null | undefined;

export type TaskRule = (value: TaskValue) => FieldCheck<unknown>;

export function isTaskField(member: string): member is TaskField {
  return isOneOf(member, TASK_FIELDS);
}

export function isTaskAmendmentField(member: string): member is TaskAmendmentField {
  return isOneOf(member, TASK_AMENDMENT_FIELDS);
}

export interface TaskChange {
  readonly field: string;
  readonly value: TaskValue;
}

export interface FieldCheck<T> {
  readonly value: T;
  readonly problem: ErrorDetail | null;
}

export function checkTitle(value: TaskValue): FieldCheck<string> {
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

export function checkDescription(value: TaskValue): FieldCheck<string> {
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

export function checkStatus(value: TaskValue): FieldCheck<TaskStatus> {
  if (typeof value === 'string' && isOneOf(value, TASK_STATUSES)) {
    return { value, problem: null };
  }

  return {
    value: 'open',
    problem: { field: 'status', message: `must be one of: ${TASK_STATUSES.join(', ')}` },
  };
}

export function checkPriority(value: TaskValue): FieldCheck<TaskPriority | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value !== 'string' || !isOneOf(value, TASK_PRIORITIES)) {
    return {
      value: null,
      problem: { field: 'priority', message: `must be one of: ${TASK_PRIORITIES.join(', ')}` },
    };
  }

  return { value, problem: null };
}

export function checkCategory(value: TaskValue): FieldCheck<TaskCategory | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value !== 'string' || !isOneOf(value, TASK_CATEGORIES)) {
    return {
      value: null,
      problem: { field: 'category', message: `must be one of: ${TASK_CATEGORIES.join(', ')}` },
    };
  }

  return { value, problem: null };
}

   
                            
  
                                                                            
                                                                    
   
export function checkDueAt(value: TaskValue): FieldCheck<Date | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value !== 'string') {
    return { value: null, problem: { field: 'dueAt', message: 'must be a moment' } };
  }

  const moment = new Date(value);

  if (Number.isNaN(moment.getTime())) {
    return { value: null, problem: { field: 'dueAt', message: 'must be a moment' } };
  }

  return { value: moment, problem: null };
}

   
                                
  
                                                                           
                                                                   
   
function checkArchived(value: TaskValue): FieldCheck<boolean> {
  if (typeof value === 'boolean') {
    return { value, problem: null };
  }

  return { value: false, problem: { field: 'archived', message: 'must be true or false' } };
}

   
                              
  
                                                                             
                                                     
   
function checkArchivedFilter(value: TaskValue): FieldCheck<boolean | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (value === 'true') {
    return { value: true, problem: null };
  }

  if (value === 'false') {
    return { value: false, problem: null };
  }

  return { value: null, problem: { field: 'archived', message: 'must be true or false' } };
}

export const DUE_FILTERS = ['overdue', 'upcoming', 'none'] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

   
                                           
  
                                                                             
                                                                          
        
   
function checkDueFilter(value: TaskValue): FieldCheck<DueFilter | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value === 'string' && isOneOf(value, DUE_FILTERS)) {
    return { value, problem: null };
  }

  return {
    value: null,
    problem: { field: 'due', message: `must be one of: ${DUE_FILTERS.join(', ')}` },
  };
}

   
                                  
  
                                                                          
                                                   
   
export const TASK_SORTS = ['created', 'due'] as const;
export type TaskSort = (typeof TASK_SORTS)[number];

   
                               
  
                                                                            
                                                
   
function checkTaskSort(value: TaskValue): FieldCheck<TaskSort | null> {
  if (value === undefined || value === null) {
    return { value: null, problem: null };
  }

  if (typeof value === 'string' && isOneOf(value, TASK_SORTS)) {
    return { value, problem: null };
  }

  return { value: null, problem: { field: 'sort', message: `must be one of: ${TASK_SORTS.join(', ')}` } };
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
  dueAt: checkDueAt,
} as const satisfies Record<TaskField, TaskRule>;

export const LISTING_RULES = {
  due: checkDueFilter,
  archived: checkArchivedFilter,
  sort: checkTaskSort,
} as const satisfies Record<'due' | 'archived' | 'sort', TaskRule>;

export const AMENDMENT_RULES = {
  ...FIELD_RULES,
  archived: checkArchived,
} as const satisfies Record<TaskAmendmentField, TaskRule>;

export function collectProblems(checks: readonly FieldCheck<unknown>[]): ErrorDetail[] {
  return checks.flatMap((check) => (check.problem === null ? [] : [check.problem]));
}
