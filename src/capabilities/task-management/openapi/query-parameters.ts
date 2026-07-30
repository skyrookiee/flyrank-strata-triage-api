import type { QueryParameter } from '../../service-runtime/openapi/api-query.decorator';
import { DUE_FILTERS, TASK_SORTS } from '../domain/task-rules';
import { TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES } from '../domain/task-values';
import { JOB_STATES } from '../jobs/job-listing';
import { REPORT_KINDS } from '../reporting/report-kind';

export const TASK_LISTING_PARAMETERS: readonly QueryParameter[] = [
  {
    name: 'status',
    description: 'The state of the task.',
    type: 'string',
    values: TASK_STATUSES,
  },
  {
    name: 'category',
    description: 'The category the model gave the task.',
    type: 'string',
    values: TASK_CATEGORIES,
  },
  {
    name: 'priority',
    description: 'The priority of the task.',
    type: 'string',
    values: TASK_PRIORITIES,
  },
  {
    name: 'due',
    description: 'The tasks that are late, the tasks that are coming, or the tasks with no date.',
    type: 'string',
    values: DUE_FILTERS,
  },
  {
    name: 'archived',
    description: 'The tasks that were put away, or the tasks that are in hand.',
    type: 'string',
    values: ['true', 'false'],
  },
  {
    name: 'search',
    description: 'The words the title or the body of the task holds.',
    type: 'string',
  },
  {
    name: 'sort',
    description: 'The order of the listing: the tasks that are due first, or the tasks that were made last.',
    type: 'string',
    values: TASK_SORTS,
  },
  {
    name: 'page',
    description: 'The page of the listing that is asked for.',
    type: 'integer',
  },
  {
    name: 'pageSize',
    description: 'The number of tasks a page holds.',
    type: 'integer',
  },
];

export const WORKFLOW_LISTING_PARAMETERS: readonly QueryParameter[] = [
  {
    name: 'page',
    description: 'The page of the listing that is asked for.',
    type: 'integer',
  },
  {
    name: 'pageSize',
    description: 'The number of workflows a page holds.',
    type: 'integer',
  },
];

export const REPORT_LISTING_PARAMETERS: readonly QueryParameter[] = [
  {
    name: 'kind',
    description: 'What the report is about.',
    type: 'string',
    values: REPORT_KINDS,
  },
  {
    name: 'page',
    description: 'The page of the listing that is asked for.',
    type: 'integer',
  },
  {
    name: 'pageSize',
    description: 'The number of reports a page holds.',
    type: 'integer',
  },
];

export const JOB_LISTING_PARAMETERS: readonly QueryParameter[] = [
  {
    name: 'state',
    description: 'The state of the work.',
    type: 'string',
    values: JOB_STATES,
  },
  {
    name: 'page',
    description: 'The page of the listing that is asked for.',
    type: 'integer',
  },
  {
    name: 'pageSize',
    description: 'The number of pieces of work a page holds.',
    type: 'integer',
  },
];
