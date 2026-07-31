import type { SchemaObject } from '@nestjs/swagger';
import { registrationRequest } from '../../src/capabilities/auth/accounts/registration-request';
import { loginRequest } from '../../src/capabilities/auth/login/login-request';
import {
  loginRequestSchema,
  refreshRequestSchema,
  registrationRequestSchema,
} from '../../src/capabilities/auth/openapi/auth-schemas';
import { refreshRequest } from '../../src/capabilities/auth/refresh/refresh-request';
import { OVERRIDE_MEMBERS } from '../../src/capabilities/task-management/classification-request';
import { DECISION_MEMBERS } from '../../src/capabilities/task-management/decision-request';
import { TASK_AMENDMENT_FIELDS, TASK_FIELDS } from '../../src/capabilities/task-management/domain/task-rules';
import { JOB_MEMBERS } from '../../src/capabilities/task-management/jobs/job-request';
import {
  classificationOverrideSchema,
  decisionRequestSchema,
  jobRequestSchema,
  reportEmailRequestSchema,
  reportRequestSchema,
  scheduleRequestSchema,
  taskAmendmentSchema,
  taskCreationSchema,
  workflowRequestSchema,
  workflowRunRequestSchema,
} from '../../src/capabilities/task-management/openapi/task-schemas';
import { REPORT_MEMBERS } from '../../src/capabilities/task-management/reporting/report-request';
import { REPORT_EMAIL_MEMBERS } from '../../src/capabilities/task-management/reporting/report-email-request';
import { SCHEDULE_MEMBERS } from '../../src/capabilities/task-management/jobs/schedule-request';
import { WORKFLOW_MEMBERS } from '../../src/capabilities/task-management/workflow-request';
import { RUN_REQUEST_MEMBERS } from '../../src/capabilities/task-management/workflow-run-request';

export interface RequestBody {
  readonly method: string;
  readonly path: string;
  readonly schema: SchemaObject;
  readonly accepted: readonly string[];
}

export const REQUEST_BODIES: readonly RequestBody[] = [
  {
    method: 'POST',
    path: '/api/v1/auth/register',
    schema: registrationRequestSchema,
    accepted: Object.keys(registrationRequest.shape),
  },
  {
    method: 'POST',
    path: '/api/v1/auth/login',
    schema: loginRequestSchema,
    accepted: Object.keys(loginRequest.shape),
  },
  {
    method: 'POST',
    path: '/api/v1/auth/refresh',
    schema: refreshRequestSchema,
    accepted: Object.keys(refreshRequest.shape),
  },
  {
    method: 'POST',
    path: '/api/v1/auth/logout',
    schema: refreshRequestSchema,
    accepted: Object.keys(refreshRequest.shape),
  },
  { method: 'POST', path: '/api/v1/tasks', schema: taskCreationSchema, accepted: [...TASK_FIELDS, 'done'] },
  {
    method: 'PATCH',
    path: '/api/v1/tasks/{id}',
    schema: taskAmendmentSchema,
    accepted: [...TASK_AMENDMENT_FIELDS, 'done'],
  },
  {
    method: 'PUT',
    path: '/api/v1/tasks/{id}',
    schema: taskAmendmentSchema,
    accepted: [...TASK_AMENDMENT_FIELDS, 'done'],
  },
  {
    method: 'POST',
    path: '/api/v1/tasks/{id}/classify',
    schema: classificationOverrideSchema,
    accepted: OVERRIDE_MEMBERS,
  },
  {
    method: 'POST',
    path: '/api/v1/tasks/{id}/decisions',
    schema: decisionRequestSchema,
    accepted: DECISION_MEMBERS,
  },
  {
    method: 'POST',
    path: '/api/v1/workflows',
    schema: workflowRequestSchema,
    accepted: WORKFLOW_MEMBERS,
  },
  {
    method: 'PUT',
    path: '/api/v1/workflows/{id}',
    schema: workflowRequestSchema,
    accepted: WORKFLOW_MEMBERS,
  },
  {
    method: 'POST',
    path: '/api/v1/workflows/{id}/runs',
    schema: workflowRunRequestSchema,
    accepted: RUN_REQUEST_MEMBERS,
  },
  { method: 'POST', path: '/api/v1/reports', schema: reportRequestSchema, accepted: REPORT_MEMBERS },
  {
    method: 'POST',
    path: '/api/v1/reports/{id}/email',
    schema: reportEmailRequestSchema,
    accepted: REPORT_EMAIL_MEMBERS,
  },
  { method: 'POST', path: '/api/v1/jobs', schema: jobRequestSchema, accepted: JOB_MEMBERS },
  {
    method: 'POST',
    path: '/api/v1/job-schedules',
    schema: scheduleRequestSchema,
    accepted: SCHEDULE_MEMBERS,
  },
];
