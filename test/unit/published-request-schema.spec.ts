import type { SchemaObject } from '@nestjs/swagger';
import { registrationRequest } from '../../src/capabilities/auth/accounts/registration-request';
import { loginRequest } from '../../src/capabilities/auth/login/login-request';
import {
  loginRequestSchema,
  refreshRequestSchema,
  registrationRequestSchema,
} from '../../src/capabilities/auth/openapi/auth-schemas';
import { refreshRequest } from '../../src/capabilities/auth/refresh/refresh-request';
import {
  OVERRIDE_MEMBERS,
  validateClassificationOverride,
} from '../../src/capabilities/task-management/classification-request';
import { DECISION_MEMBERS, validateDecisionRequest } from '../../src/capabilities/task-management/decision-request';
import { TASK_AMENDMENT_FIELDS, TASK_FIELDS } from '../../src/capabilities/task-management/domain/task-rules';
import { JOB_MEMBERS, validateJobRequest } from '../../src/capabilities/task-management/jobs/job-request';
import {
  classificationOverrideSchema,
  decisionRequestSchema,
  jobRequestSchema,
  reportRequestSchema,
  taskAmendmentSchema,
  taskCreationSchema,
  workflowRequestSchema,
  workflowRunRequestSchema,
} from '../../src/capabilities/task-management/openapi/task-schemas';
import { REPORT_MEMBERS, validateReportRequest } from '../../src/capabilities/task-management/reporting/report-request';
import { validateTaskAmendment, validateTaskCreation } from '../../src/capabilities/task-management/task-request';
import { WORKFLOW_MEMBERS, validateWorkflowRequest } from '../../src/capabilities/task-management/workflow-request';
import {
  RUN_REQUEST_MEMBERS,
  validateWorkflowRunRequest,
} from '../../src/capabilities/task-management/workflow-run-request';

interface PublishedRequest {
  readonly name: string;
  readonly schema: SchemaObject;
  readonly accepted: readonly string[];
  readonly body: Record<string, unknown>;
  readonly accepts: (body: Record<string, unknown>) => unknown;
}

const PUBLISHED: readonly PublishedRequest[] = [
  {
    name: 'the registration',
    schema: registrationRequestSchema,
    accepted: Object.keys(registrationRequest.shape),
    body: { email: 'someone@example.com', password: 'a-password-long-enough' },
    accepts: (body) => registrationRequest.parse(body),
  },
  {
    name: 'the login',
    schema: loginRequestSchema,
    accepted: Object.keys(loginRequest.shape),
    body: { email: 'someone@example.com', password: 'a-password' },
    accepts: (body) => loginRequest.parse(body),
  },
  {
    name: 'the refresh',
    schema: refreshRequestSchema,
    accepted: Object.keys(refreshRequest.shape),
    body: { refreshToken: 'a-refresh-token' },
    accepts: (body) => refreshRequest.parse(body),
  },
  {
    name: 'the creation of a task',
    schema: taskCreationSchema,
    accepted: [...TASK_FIELDS, 'done'],
    body: {
      title: 'Checkout returns 500 on empty cart',
      description: 'A customer with an empty cart sees a 500 from the checkout endpoint.',
      status: 'open',
      done: false,
      priority: 'high',
      category: 'bug',
      dueAt: '2026-10-21T12:00:00.000Z',
    },
    accepts: (body) => validateTaskCreation(body),
  },
  {
    name: 'the amendment of a task',
    schema: taskAmendmentSchema,
    accepted: [...TASK_AMENDMENT_FIELDS, 'done'],
    body: {
      title: 'Checkout returns 500 on empty cart',
      description: 'A customer with an empty cart sees a 500 from the checkout endpoint.',
      status: 'open',
      done: false,
      priority: 'high',
      category: 'bug',
      dueAt: '2026-10-21T12:00:00.000Z',
      archived: false,
    },
    accepts: (body) => validateTaskAmendment(body),
  },
  {
    name: 'the classification of a task',
    schema: classificationOverrideSchema,
    accepted: OVERRIDE_MEMBERS,
    body: {
      title: 'Checkout returns 500 on empty cart',
      description: 'A customer with an empty cart sees a 500 from the checkout endpoint.',
    },
    accepts: (body) => validateClassificationOverride(body),
  },
  {
    name: 'the decision about a task',
    schema: decisionRequestSchema,
    accepted: DECISION_MEMBERS,
    body: { question: 'Should the queue be introduced?' },
    accepts: (body) => validateDecisionRequest(body),
  },
  {
    name: 'the workflow',
    schema: workflowRequestSchema,
    accepted: WORKFLOW_MEMBERS,
    body: {
      name: 'The billing question',
      graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] },
    },
    accepts: (body) => validateWorkflowRequest(body),
  },
  {
    name: 'the run of a workflow',
    schema: workflowRunRequestSchema,
    accepted: RUN_REQUEST_MEMBERS,
    body: { taskId: '8a2f4c71-1d3e-4a6b-9c05-7e1f2b3c4d59' },
    accepts: (body) => validateWorkflowRunRequest(body),
  },
  {
    name: 'the report',
    schema: reportRequestSchema,
    accepted: REPORT_MEMBERS,
    body: {
      force: true,
      kind: 'usage',
      later: false,
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-08T00:00:00.000Z',
      days: 7,
    },
    accepts: (body) => validateReportRequest(body),
  },
  {
    name: 'the job',
    schema: jobRequestSchema,
    accepted: JOB_MEMBERS,
    body: { kind: 'usage', force: true },
    accepts: (body) => validateJobRequest(body),
  },
];

describe('the published schema names the members the request accepts', () => {
  it('names the members every request accepts', () => {
    const differences: string[] = [];

    for (const published of PUBLISHED) {
      const named = Object.keys(published.schema.properties ?? {}).sort();
      const accepted = [...published.accepted].sort();

      for (const member of named) {
        if (!accepted.includes(member)) {
          differences.push(
            `the published schema of ${published.name} names ${member}, and the request does not accept it`,
          );
        }
      }

      for (const member of accepted) {
        if (!named.includes(member)) {
          differences.push(
            `the request of ${published.name} accepts ${member}, and the published schema does not name it`,
          );
        }
      }
    }

    expect(differences).toEqual([]);
  });

  it('accepts the body it publishes', () => {
    const refusals: string[] = [];

    for (const published of PUBLISHED) {
      const named = Object.keys(published.schema.properties ?? {}).sort();
      const sent = Object.keys(published.body).sort();

      if (named.join(', ') !== sent.join(', ')) {
        refusals.push(
          `the published schema of ${published.name} names ${named.join(', ')}, and the body carries ${sent.join(', ')}`,
        );
        continue;
      }

      try {
        published.accepts(published.body);
      } catch (error) {
        refusals.push(
          `the request of ${published.name} refuses the body it publishes: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    expect(refusals).toEqual([]);
  });

  it('names a member of every request', () => {
    const unnamed = PUBLISHED.filter((published) => Object.keys(published.schema.properties ?? {}).length === 0).map(
      (published) => published.name,
    );

    expect(unnamed).toEqual([]);
  });
});
