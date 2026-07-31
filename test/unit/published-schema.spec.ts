import type { SchemaObject } from '@nestjs/swagger';
import { toAccountResponse } from '../../src/capabilities/auth/accounts/account-response';
import type { AccountIdentity } from '../../src/capabilities/auth/accounts/account-identity';
import { accountSchema, sessionSchema, tokenSchema } from '../../src/capabilities/auth/openapi/auth-schemas';
import type { IssuedToken } from '../../src/capabilities/auth/tokens/token.service';
import type { ClassificationAttempt } from '../../src/capabilities/ai-triage/attempts/attempt-mapping';
import { usageSchema, usageTotalsSchema } from '../../src/capabilities/ai-triage/openapi/triage-schemas';
import { toUsageResponse } from '../../src/capabilities/ai-triage/usage/usage-response';
import type { UsageTotals } from '../../src/capabilities/ai-triage/usage/usage-totals';
import type { UsageWindow } from '../../src/capabilities/ai-triage/usage/usage-window';
import {
  toClassificationHistoryResponse,
  toClassificationResponse,
} from '../../src/capabilities/task-management/classification-response';
import { toDecisionResponse } from '../../src/capabilities/task-management/decision-response';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import type { Workflow } from '../../src/capabilities/task-management/domain/workflow';
import type { WorkflowRun } from '../../src/capabilities/task-management/domain/workflow-run';
import type { Job } from '../../src/capabilities/task-management/jobs/job';
import { toJobResponse } from '../../src/capabilities/task-management/jobs/job-response';
import {
  classificationEnvelopeSchema,
  classificationHistorySchema,
  classificationSchema,
  decisionSchema,
  jobSchema,
  jobStepSchema,
  reportSchema,
  runStepSchema,
  taskPageSchema,
  taskSchema,
  workflowPageSchema,
  workflowRunSchema,
  workflowSchema,
} from '../../src/capabilities/task-management/openapi/task-schemas';
import type { Report } from '../../src/capabilities/task-management/reporting/report';
import { toReportResponse } from '../../src/capabilities/task-management/reporting/report-response';
import { toTaskPageResponse, toTaskResponse } from '../../src/capabilities/task-management/task-response';
import { toWorkflowPageResponse, toWorkflowResponse } from '../../src/capabilities/task-management/workflow-response';
import { toWorkflowRunResponse } from '../../src/capabilities/task-management/workflow-run-response';

const T0 = new Date('2026-10-25T09:14:02.771Z');
const T1 = new Date('2026-10-25T09:15:40.208Z');

const ACCOUNT: AccountIdentity = {
  id: '4f2c9a10-6c1b-4a6e-9f1d-2b7c5d8e4a31',
  email: 'someone@example.com',
  createdAt: T0,
};

const TOKEN: IssuedToken = {
  accessToken: 'an-access-token',
  tokenType: 'Bearer',
  expiresIn: 900,
};

const SESSION = { ...TOKEN, refreshToken: 'a-refresh-token', refreshTokenExpiresIn: 604800 };

const TASK: Task = {
  id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
  ownerId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  title: 'Checkout returns 500 on empty cart',
  description: 'Reproduced on staging after the Friday payment deploy.',
  status: 'open',
  priority: 'high',
  category: 'bug',
  dueAt: null,
  completedAt: null,
  archivedAt: null,
  createdAt: T0,
  updatedAt: T1,
};

const WORKFLOW: Workflow = {
  id: 'a-workflow',
  ownerId: TASK.ownerId,
  name: 'Triage a defect',
  graph: { nodes: [{ id: 'only', prompt: 'Is it done?', yes: null, no: null }] },
  createdAt: T0,
  updatedAt: T1,
};

const RUN: WorkflowRun = {
  id: '9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b',
  ownerId: TASK.ownerId,
  workflowId: WORKFLOW.id,
  taskId: TASK.id,
  state: 'completed',
  startedAt: T0,
  finishedAt: T1,
  steps: [
    {
      position: 1,
      nodeId: 'only',
      answer: 'YES',
      outcome: 'completed',
      failureReason: null,
      elapsedMs: 12,
      attempts: 1,
    },
  ],
};

const ATTEMPT: ClassificationAttempt = {
  id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
  taskId: TASK.id,
  status: 'success',
  category: 'bug',
  priority: 'high',
  confidence: 0.94,
  reason: 'The cart totals endpoint dereferences a null total.',
  suggestedLabels: ['payments', 'regression'],
  failureReason: null,
  model: 'a-test-model',
  promptVersion: 'a-test-prompt-version',
  providerRequestId: 'req-1234',
  inputTokens: 812,
  outputTokens: 64,
  durationMs: 1420,
  repairCount: 0,
  createdAt: T0,
};

const TOTALS: UsageTotals = {
  attempts: 6,
  succeeded: 3,
  repaired: 2,
  failed: 1,
  inputTokens: 3612,
  outputTokens: 517,
  avgDurationMs: 1584,
  p95DurationMs: 3000,
  repairRate: 0.4,
  inputTokensPerThousand: 602000,
  outputTokensPerThousand: 86167,
  totalTokensPerThousand: 688167,
};

const WINDOW: UsageWindow = { from: new Date('2026-10-01T00:00:00.000Z'), to: T1 };

const REPORT: Report = {
  id: '0d2f6a1c-1111-2222-3333-444455556666',
  ownerId: TASK.ownerId,
  kind: 'usage',
  day: '2026-10-20',
  periodFrom: new Date('2026-09-20T00:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  expiresAt: new Date('2027-01-19T00:00:00.000Z'),
  paramsHash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
  forced: false,
  filePath: '/var/lib/postgresql/data/strata-reports/0d2f6a1c-1111-2222-3333-444455556666.pdf',
  byteSize: 4096,
  state: 'ready',
  failureReason: null,
  createdAt: T0,
};

const JOB: Job = {
  id: '6b2f0f3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  ownerId: TASK.ownerId,
  name: 'report',
  payload: { kind: 'usage', force: false },
  state: 'done',
  attempts: 1,
  maxAttempts: 3,
  availableAt: T0,
  result: { reportId: REPORT.id },
  failureReason: null,
  createdAt: T0,
  startedAt: T0,
  completedAt: T1,
  steps: [
    {
      position: 1,
      name: 'draw',
      state: 'done',
      output: null,
      failureReason: null,
      startedAt: T0,
      finishedAt: T1,
    },
  ],
};

const CLASSIFICATION = toClassificationResponse(ATTEMPT);
const TASK_ANSWER = toTaskResponse(TASK);
const JOB_ANSWER = toJobResponse(JOB);
const RUN_ANSWER = toWorkflowRunResponse(RUN);
const KINDS = { classifications: TOTALS, decisions: { ...TOTALS, attempts: 0 } };
const USAGE_ANSWER = toUsageResponse(TOTALS, KINDS, WINDOW);

const PUBLISHED: readonly { readonly name: string; readonly schema: SchemaObject; readonly answer: object }[] = [
  { name: 'the account', schema: accountSchema, answer: toAccountResponse(ACCOUNT) },
  { name: 'the token', schema: tokenSchema, answer: TOKEN },
  { name: 'the session', schema: sessionSchema, answer: SESSION },
  { name: 'the task', schema: taskSchema, answer: TASK_ANSWER },
  {
    name: 'the page of tasks',
    schema: taskPageSchema,
    answer: toTaskPageResponse({ items: [TASK], page: 1, pageSize: 20, total: 1, totalPages: 1 }),
  },
  { name: 'the classification', schema: classificationSchema, answer: CLASSIFICATION },
  {
    name: 'the classification and the task it was applied to',
    schema: classificationEnvelopeSchema,
    answer: { classification: CLASSIFICATION, task: TASK_ANSWER },
  },
  {
    name: 'the history of the attempts',
    schema: classificationHistorySchema,
    answer: toClassificationHistoryResponse([ATTEMPT]),
  },
  {
    name: 'the decision',
    schema: decisionSchema,
    answer: toDecisionResponse({
      decision: 'YES',
      model: 'a-test-model',
      promptVersion: 'a-test-prompt-version',
      inputTokens: 120,
      outputTokens: 12,
      durationMs: 900,
    }),
  },
  { name: 'the workflow', schema: workflowSchema, answer: toWorkflowResponse(WORKFLOW) },
  {
    name: 'the page of workflows',
    schema: workflowPageSchema,
    answer: toWorkflowPageResponse({ items: [WORKFLOW], page: 1, pageSize: 20, total: 1, totalPages: 1 }),
  },
  { name: 'the run', schema: workflowRunSchema, answer: RUN_ANSWER },
  { name: 'the step of a run', schema: runStepSchema, answer: RUN_ANSWER.steps[0] ?? {} },
  { name: 'the report', schema: reportSchema, answer: toReportResponse(REPORT) },
  { name: 'the job', schema: jobSchema, answer: JOB_ANSWER },
  { name: 'the step of a job', schema: jobStepSchema, answer: JOB_ANSWER.steps[0] ?? {} },
  { name: 'the usage', schema: usageSchema, answer: USAGE_ANSWER },
  { name: 'the totals of the usage', schema: usageTotalsSchema, answer: USAGE_ANSWER.totals },
];

describe('the published schema names the members the answer carries', () => {
  it('names the members every answer carries', () => {
    const differences: string[] = [];

    for (const published of PUBLISHED) {
      const named = Object.keys(published.schema.properties ?? {}).sort();
      const carried = Object.keys(published.answer).sort();

      for (const member of named) {
        if (!carried.includes(member)) {
          differences.push(`the schema of ${published.name} names ${member}, and the answer does not carry it`);
        }
      }

      for (const member of carried) {
        if (!named.includes(member)) {
          differences.push(`the answer of ${published.name} carries ${member}, and the schema does not name it`);
        }
      }

      for (const member of published.schema.required ?? []) {
        if (!carried.includes(member)) {
          differences.push(`the schema of ${published.name} requires ${member}, and the answer does not carry it`);
        }
      }
    }

    expect(differences).toEqual([]);
  });

  it('names a member of every answer', () => {
    const unnamed = PUBLISHED.filter((published) => Object.keys(published.schema.properties ?? {}).length === 0).map(
      (published) => published.name,
    );

    expect(unnamed).toEqual([]);
  });
});
