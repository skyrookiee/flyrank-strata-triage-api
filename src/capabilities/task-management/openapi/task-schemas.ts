import type { SchemaObject } from '@nestjs/swagger';
import { SCHEDULE_DELIVERIES } from '../jobs/schedule-request';
import {
  MAXIMUM_LABEL_LENGTH,
  MAXIMUM_LABELS,
  MAXIMUM_REASON_LENGTH,
} from '../../ai-triage/response/classification-validator';
import { MAXIMUM_QUESTION_LENGTH } from '../decision-request';
import { MAXIMUM_DESCRIPTION_LENGTH, MAXIMUM_TITLE_LENGTH } from '../domain/task-rules';
import { TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES } from '../domain/task-values';
import { MAXIMUM_NODES, MAXIMUM_NODE_ID_LENGTH, MAXIMUM_PROMPT_LENGTH } from '../domain/workflow-graph';
import { MAXIMUM_WORKFLOW_NAME_LENGTH } from '../domain/workflow-rules';

export const taskSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'title',
    'description',
    'status',
    'done',
    'priority',
    'category',
    'dueAt',
    'completedAt',
    'archivedAt',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', example: '8a2f4c71-1d3e-4a6b-9c05-7e1f2b3c4d59' },
    title: { type: 'string', maxLength: MAXIMUM_TITLE_LENGTH, example: 'Checkout returns 500 on empty cart' },
    description: {
      type: 'string',
      maxLength: MAXIMUM_DESCRIPTION_LENGTH,
      example: 'A customer with an empty cart sees a 500 from the checkout endpoint.',
    },
    status: { type: 'string', enum: [...TASK_STATUSES] },
    done: {
      type: 'boolean',
      description: 'Whether the task is done. The boolean view of the status lifecycle.',
    },
    priority: { type: 'string', nullable: true, enum: [...TASK_PRIORITIES] },
    category: { type: 'string', nullable: true, enum: [...TASK_CATEGORIES] },
    dueAt: { type: 'string', format: 'date-time', nullable: true },
    completedAt: { type: 'string', format: 'date-time', nullable: true },
    archivedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const taskPageSchema: SchemaObject = {
  type: 'object',
  required: ['items', 'page', 'pageSize', 'total', 'totalPages'],
  properties: {
    items: { type: 'array', items: taskSchema },
    page: { type: 'integer', example: 1 },
    pageSize: { type: 'integer', example: 20 },
    total: { type: 'integer', example: 1 },
    totalPages: { type: 'integer', example: 1 },
  },
};

export const taskCreationSchema: SchemaObject = {
  type: 'object',
  required: ['title'],
  properties: {
    title: {
      type: 'string',
      minLength: 1,
      maxLength: MAXIMUM_TITLE_LENGTH,
      example: 'Checkout returns 500 on empty cart',
    },
    description: { type: 'string', nullable: true, maxLength: MAXIMUM_DESCRIPTION_LENGTH },
    status: { type: 'string', enum: [...TASK_STATUSES] },
    done: {
      type: 'boolean',
      description: 'Whether the task is done. The status wins when both are given.',
    },
    priority: { type: 'string', nullable: true, enum: [...TASK_PRIORITIES] },
    category: { type: 'string', nullable: true, enum: [...TASK_CATEGORIES] },
    dueAt: { type: 'string', format: 'date-time', nullable: true },
  },
};

export const taskAmendmentSchema: SchemaObject = {
  type: 'object',
  minProperties: 1,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: MAXIMUM_TITLE_LENGTH },
    description: { type: 'string', nullable: true, maxLength: MAXIMUM_DESCRIPTION_LENGTH },
    status: { type: 'string', enum: [...TASK_STATUSES] },
    done: {
      type: 'boolean',
      description: 'Whether the task is done. The status wins when both are given.',
    },
    priority: { type: 'string', nullable: true, enum: [...TASK_PRIORITIES] },
    category: { type: 'string', nullable: true, enum: [...TASK_CATEGORIES] },
    dueAt: { type: 'string', format: 'date-time', nullable: true },
    archived: {
      type: 'boolean',
      description:
        'Whether the task is put away. A task that is put away is not shown among the tasks that are in hand.',
    },
  },
};

export const classificationSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'category',
    'priority',
    'confidence',
    'reason',
    'suggestedLabels',
    'status',
    'failureReason',
    'model',
    'promptVersion',
    'inputTokens',
    'outputTokens',
    'durationMs',
    'repairCount',
    'createdAt',
  ],
  properties: {
    id: { type: 'string' },
    category: { type: 'string', nullable: true, enum: [...TASK_CATEGORIES] },
    priority: { type: 'string', nullable: true, enum: [...TASK_PRIORITIES] },
    confidence: { type: 'number', nullable: true, minimum: 0, maximum: 1 },
    reason: {
      type: 'string',
      nullable: true,
      minLength: 1,
      maxLength: MAXIMUM_REASON_LENGTH,
      example: 'The cart totals endpoint returns null for a zero-item cart.',
    },
    suggestedLabels: {
      type: 'array',
      maxItems: MAXIMUM_LABELS,
      items: { type: 'string', maxLength: MAXIMUM_LABEL_LENGTH },
    },
    status: { type: 'string', enum: ['success', 'repaired', 'failed'] },
    failureReason: { type: 'string', nullable: true, example: 'unavailable' },
    model: { type: 'string', example: 'MiniMax-M3.1-Flash' },
    promptVersion: { type: 'string', description: 'The version of the prompt asset the answer came from.' },
    inputTokens: { type: 'integer', nullable: true },
    outputTokens: { type: 'integer', nullable: true },
    durationMs: { type: 'integer', nullable: true },
    repairCount: { type: 'integer' },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

export const classificationEnvelopeSchema: SchemaObject = {
  type: 'object',
  required: ['classification', 'task'],
  properties: {
    classification: classificationSchema,
    task: taskSchema,
  },
};

export const classificationHistorySchema: SchemaObject = {
  type: 'object',
  required: ['items', 'total'],
  properties: {
    items: { type: 'array', items: classificationSchema },
    total: { type: 'integer' },
  },
};

export const classificationOverrideSchema: SchemaObject = {
  type: 'object',
  properties: {
    title: { type: 'string', minLength: 1, maxLength: MAXIMUM_TITLE_LENGTH },
    description: { type: 'string', maxLength: MAXIMUM_DESCRIPTION_LENGTH },
  },
};

export const decisionSchema: SchemaObject = {
  type: 'object',
  required: ['decision', 'model', 'promptVersion', 'inputTokens', 'outputTokens', 'durationMs'],
  properties: {
    decision: { type: 'string', enum: ['YES', 'NO'] },
    model: { type: 'string', example: 'MiniMax-M3.1-Flash' },
    promptVersion: { type: 'string', description: 'The version of the prompt asset the answer came from.' },
    inputTokens: { type: 'integer', nullable: true },
    outputTokens: { type: 'integer', nullable: true },
    durationMs: { type: 'integer' },
  },
};

export const decisionRequestSchema: SchemaObject = {
  type: 'object',
  required: ['question'],
  properties: {
    question: {
      type: 'string',
      minLength: 1,
      maxLength: MAXIMUM_QUESTION_LENGTH,
      example: 'Should the queue be introduced?',
    },
  },
};

export const workflowNodeSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'prompt', 'yes', 'no'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: MAXIMUM_NODE_ID_LENGTH },
    prompt: { type: 'string', minLength: 1, maxLength: MAXIMUM_PROMPT_LENGTH },
    yes: { type: 'string', nullable: true },
    no: { type: 'string', nullable: true },
  },
};

export const workflowGraphSchema: SchemaObject = {
  type: 'object',
  required: ['nodes'],
  properties: {
    nodes: { type: 'array', minItems: 1, maxItems: MAXIMUM_NODES, items: workflowNodeSchema },
  },
};

export const workflowRequestSchema: SchemaObject = {
  type: 'object',
  required: ['name', 'graph'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: MAXIMUM_WORKFLOW_NAME_LENGTH, example: 'The billing question' },
    graph: workflowGraphSchema,
  },
};

export const workflowSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'name', 'graph', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string' },
    name: { type: 'string', maxLength: MAXIMUM_WORKFLOW_NAME_LENGTH },
    graph: workflowGraphSchema,
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

export const workflowPageSchema: SchemaObject = {
  type: 'object',
  required: ['items', 'page', 'pageSize', 'total', 'totalPages'],
  properties: {
    items: { type: 'array', items: workflowSchema },
    page: { type: 'integer' },
    pageSize: { type: 'integer' },
    total: { type: 'integer' },
    totalPages: { type: 'integer' },
  },
};

export const runStepSchema: SchemaObject = {
  type: 'object',
  required: ['position', 'nodeId', 'answer', 'outcome', 'failureReason', 'elapsedMs', 'attempts'],
  properties: {
    position: { type: 'integer' },
    nodeId: { type: 'string' },
    answer: { type: 'string', nullable: true, enum: ['YES', 'NO'] },
    outcome: { type: 'string', enum: ['completed', 'failed'] },
    failureReason: { type: 'string', nullable: true },
    elapsedMs: { type: 'integer' },
    attempts: { type: 'integer' },
  },
};

export const workflowRunSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'workflowId', 'taskId', 'state', 'startedAt', 'finishedAt', 'steps'],
  properties: {
    id: { type: 'string' },
    workflowId: { type: 'string' },
    taskId: { type: 'string' },
    state: { type: 'string', enum: ['pending', 'running', 'completed', 'failed'] },
    startedAt: { type: 'string', format: 'date-time' },
    finishedAt: { type: 'string', format: 'date-time', nullable: true },
    steps: { type: 'array', items: runStepSchema },
  },
};

export const workflowRunRequestSchema: SchemaObject = {
  type: 'object',
  required: ['taskId'],
  properties: {
    taskId: { type: 'string', example: '8a2f4c71-1d3e-4a6b-9c05-7e1f2b3c4d59' },
  },
};

export const reportSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'kind', 'day', 'period', 'file', 'generatedAt', 'byteSize', 'state', 'expiresAt', 'failureReason'],
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', example: 'usage' },
    day: { type: 'string', example: '2026-10-29' },
    period: {
      type: 'object',
      required: ['from', 'to'],
      description: 'The period the report covers. The upper bound is not part of the period.',
      properties: {
        from: { type: 'string', format: 'date-time' },
        to: { type: 'string', format: 'date-time' },
      },
    },
    file: { type: 'string', description: 'The path the report file was written to.' },
    generatedAt: { type: 'string', format: 'date-time' },
    byteSize: { type: 'integer' },
    state: {
      type: 'string',
      enum: ['pending', 'ready', 'failed', 'expired'],
      description: 'The state of the report.',
    },
    expiresAt: { type: 'string', format: 'date-time', description: 'The moment the document is let go.' },
    failureReason: {
      type: 'string',
      nullable: true,
      description: 'Why the document could not be drawn, when it could not be drawn.',
    },
  },
};

export const reportEmailRequestSchema: SchemaObject = {
  type: 'object',
  properties: {
    to: {
      type: 'string',
      description: 'The address the report is sent to. The address of the account is used when it is not named.',
    },
  },
};

export const reportRequestSchema: SchemaObject = {
  type: 'object',
  properties: {
    force: { type: 'boolean', description: 'Whether a report that already exists is written again.' },
    later: {
      type: 'boolean',
      description:
        'Whether the report is drawn by the worker. The answer comes at once, and the report is ready when it is drawn.',
    },
    kind: {
      type: 'string',
      enum: ['usage', 'operations', 'combined'],
      description: 'What the report is about: the work of the model, the work of the account, or both.',
    },
    from: {
      type: 'string',
      format: 'date-time',
      description: 'The beginning of the period the report covers. The default is thirty days ago.',
    },
    to: {
      type: 'string',
      format: 'date-time',
      description: 'The end of the period the report covers. The end is not part of the period.',
    },
    days: {
      type: 'integer',
      description: 'The number of days the report covers, ending now. It cannot be named with from or to.',
    },
  },
};

export const reportPageSchema: SchemaObject = {
  type: 'object',
  required: ['items', 'page', 'pageSize', 'total', 'totalPages'],
  properties: {
    items: { type: 'array', items: reportSchema },
    page: { type: 'integer' },
    pageSize: { type: 'integer' },
    total: { type: 'integer' },
    totalPages: { type: 'integer' },
  },
};

export const jobStepSchema: SchemaObject = {
  type: 'object',
  required: ['position', 'name', 'state', 'failureReason', 'finishedAt'],
  properties: {
    position: { type: 'integer' },
    name: { type: 'string' },
    state: { type: 'string' },
    failureReason: { type: 'string', nullable: true },
    finishedAt: { type: 'string', format: 'date-time', nullable: true },
  },
};

export const jobSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'status',
    'kind',
    'attempts',
    'createdAt',
    'startedAt',
    'completedAt',
    'waitMs',
    'reportId',
    'failureReason',
    'steps',
  ],
  properties: {
    id: { type: 'string' },
    status: { type: 'string' },
    kind: { type: 'string', example: 'usage' },
    attempts: { type: 'integer' },
    createdAt: { type: 'string', format: 'date-time' },
    startedAt: { type: 'string', format: 'date-time', nullable: true },
    completedAt: { type: 'string', format: 'date-time', nullable: true },
    waitMs: {
      type: 'integer',
      nullable: true,
      description: 'The milliseconds the work waited between being admitted and being taken.',
    },
    reportId: { type: 'string', nullable: true },
    failureReason: { type: 'string', nullable: true },
    steps: { type: 'array', items: jobStepSchema },
  },
};

export const scheduleRequestSchema: SchemaObject = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', example: 'report' },
    intervalMinutes: {
      type: 'integer',
      nullable: true,
      description: 'The minutes between two fires of the schedule.',
    },
    cron: {
      type: 'string',
      nullable: true,
      example: '0 8 * * 1',
      description:
        'The clock the schedule fires on: minute, hour, day of the month, month, day of the week, in UTC. The schedule names either the minutes or the clock, never both.',
    },
    deliver: {
      type: 'string',
      enum: [...SCHEDULE_DELIVERIES],
      default: 'none',
      description: 'What the schedule does with the report it makes.',
    },
  },
};

export const scheduleSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'name', 'intervalMinutes', 'cron', 'deliver', 'nextFireInWords', 'nextFireAt', 'createdAt'],
  properties: {
    id: { type: 'string' },
    name: { type: 'string', example: 'report' },
    intervalMinutes: { type: 'integer', nullable: true },
    cron: {
      type: 'string',
      nullable: true,
      example: '0 8 * * 1',
      description: 'The clock the schedule fires on, when it names one.',
    },
    deliver: {
      type: 'string',
      enum: [...SCHEDULE_DELIVERIES],
      description: 'What the schedule does with the report it makes.',
    },
    nextFireInWords: {
      type: 'string',
      example: 'every Monday at 08:00',
      description: 'What the schedule says about itself, in words.',
    },
    nextFireAt: { type: 'string', format: 'date-time' },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

export const scheduleListSchema: SchemaObject = {
  type: 'array',
  items: scheduleSchema,
};

export const scheduleFireSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'jobId', 'dueAt', 'firedAt', 'late'],
  properties: {
    id: { type: 'string' },
    jobId: { type: 'string', nullable: true },
    dueAt: { type: 'string', format: 'date-time' },
    firedAt: { type: 'string', format: 'date-time' },
    late: { type: 'boolean', description: 'Whether the fire was made after the service was down.' },
  },
};

export const scheduleFireListSchema: SchemaObject = {
  type: 'array',
  items: scheduleFireSchema,
};

export const jobPageSchema: SchemaObject = {
  type: 'object',
  required: ['items', 'page', 'pageSize', 'total', 'totalPages'],
  properties: {
    items: { type: 'array', items: jobSchema },
    page: { type: 'integer' },
    pageSize: { type: 'integer' },
    total: { type: 'integer' },
    totalPages: { type: 'integer' },
  },
};

export const jobRequestSchema: SchemaObject = {
  type: 'object',
  required: ['kind'],
  properties: {
    kind: { type: 'string', enum: ['usage'] },
    force: { type: 'boolean' },
  },
};
