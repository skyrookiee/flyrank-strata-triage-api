import request from 'supertest';
import { DataSource } from 'typeorm';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { ACCOUNT_PASSWORD } from '../support/account';
import { createJourneyAccount, JOURNEY_ANSWER, JOURNEY_TOKENS, scriptJourneyAnswer } from '../support/journey-fixture';
import { registerTaskApplication } from '../support/task-application';

const TASKS = '/api/v1/tasks';
const WORKFLOWS = '/api/v1/workflows';
const REPORTS = '/api/v1/reports';
const JOBS = '/api/v1/jobs';
const ME = '/api/v1/auth/me';
const USAGE = '/api/v1/ai/usage';
const FIRST = 'first';
const SECOND = 'second';
const TITLE = 'Checkout returns 500 on an empty cart';
const DESCRIPTION = 'The cart totals endpoint dereferences a null total.';
type Table = 'tasks' | 'users' | 'ai_classifications';

const JOURNEY_GRAPH = {
  nodes: [
    { id: 'defect', prompt: 'Is this a defect rather than a feature request?', yes: 'review', no: 'review' },
    { id: 'review', prompt: 'Does it need a review?', yes: null, no: null },
  ],
};

interface TaskBody {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface ClassificationBody {
  readonly id: string;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly status: string;
  readonly repairCount: number;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
}

interface PageBody {
  readonly items: TaskBody[];
  readonly total: number;
}

interface UsageBody {
  readonly totals: Record<string, number>;
}

interface ErrorBody {
  readonly code: string;
  readonly details: { field: string; message: string }[] | null;
}

interface TaskRow {
  readonly owner_id: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  readonly priority: string | null;
  readonly category: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

interface ClassificationRow {
  readonly task_id: string;
  readonly status: string;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly model: string;
  readonly prompt_version: string;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly repair_count: number;
}

describe('the whole journey over HTTP', () => {
  const started = registerTaskApplication();

  function at(label: string, expectation: string, actual: unknown, expected: unknown): void {
    expect({ label, expectation, actual }).toEqual({ label, expectation, actual: expected });
  }

  it('walks one caller from registration to deletion', async () => {
    const server = started().server;
    const dataSource = started().app.get(DataSource);

    function adapterWasBuilt(): boolean {
      try {
        started().app.get(ProviderAdapter);
        return true;
      } catch {
        return false;
      }
    }

    async function countOf(table: Table): Promise<number> {
      const rows = await dataSource.query<{ count: string }[]>(`SELECT count(*) FROM ${table}`);

      return Number(rows[0]?.count ?? 0);
    }

    scriptJourneyAnswer(started().provider);

    const registered = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: `journey-${FIRST}@example.com`, password: ACCOUNT_PASSWORD });

    at('step 1', 'the registration answers 201', registered.status, 201);

    const account = registered.body as { id: string; email: string; createdAt: string };

    at('step 1', 'the registration body carries the three members', Object.keys(account).sort(), [
      'createdAt',
      'email',
      'id',
    ]);
    at('step 1', 'the registration body carries no password', 'password' in account, false);
    at(
      'step 1',
      'the registration body carries the address it was given',
      account.email,
      `journey-${FIRST}@example.com`,
    );

    const loggedIn = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: `journey-${FIRST}@example.com`, password: ACCOUNT_PASSWORD });

    at('step 2', 'the login answers 200', loggedIn.status, 200);

    const issued = loggedIn.body as {
      accessToken: string;
      tokenType: string;
      expiresIn: number;
      refreshToken: string;
      refreshTokenExpiresIn: number;
    };

    at('step 2', 'the login body carries the five members', Object.keys(issued).sort(), [
      'accessToken',
      'expiresIn',
      'refreshToken',
      'refreshTokenExpiresIn',
      'tokenType',
    ]);
    at('step 2', 'the token type is Bearer', issued.tokenType, 'Bearer');
    at('step 2', 'the token expires', issued.expiresIn > 0, true);
    at('step 2', 'the refresh token is not the access token', issued.refreshToken !== issued.accessToken, true);

    const authorization = `Bearer ${issued.accessToken}`;

    const current = await request(server).get(ME).set('authorization', authorization);

    at('step 3', 'the current account answers 200', current.status, 200);
    at('step 3', 'the current account is the one that was registered', (current.body as { id: string }).id, account.id);

    const created = await request(server)
      .post(TASKS)
      .set('authorization', authorization)
      .send({ title: TITLE, description: DESCRIPTION });

    at('step 4', 'the task is created with 201', created.status, 201);

    const task = created.body as TaskBody;

    at('step 4', 'the new task is open', task.status, 'open');
    at('step 4', 'the new task carries no priority', task.priority, null);
    at('step 4', 'the new task carries no category', task.category, null);

    const taskId = task.id;

    const createdRows = await dataSource.query<TaskRow[]>('SELECT * FROM tasks WHERE id = $1', [taskId]);
    const createdRow = createdRows[0];

    at('the task row', 'belongs to the account that created it', createdRow?.owner_id, account.id);
    at('the task row', 'carries the title that was sent', createdRow?.title, TITLE);
    at('the task row', 'carries the description that was sent', createdRow?.description, DESCRIPTION);
    at('the task row', 'is open', createdRow?.status, 'open');
    at('the task row', 'carries no priority', createdRow?.priority, null);
    at('the task row', 'carries no category', createdRow?.category, null);
    at(
      'the task row',
      'was created at the moment it was last changed',
      createdRow?.created_at.getTime(),
      createdRow?.updated_at.getTime(),
    );

    const classified = await request(server)
      .post(`${TASKS}/${taskId}/classify`)
      .set('authorization', authorization)
      .send({});

    at('step 5', 'the classification answers 200', classified.status, 200);

    const envelope = classified.body as { classification: ClassificationBody; task: TaskBody };
    const classification = envelope.classification;

    at('step 5', 'the category is the one the provider gave', classification.category, JOURNEY_ANSWER.category);
    at('step 5', 'the priority is the one the provider gave', classification.priority, JOURNEY_ANSWER.priority);
    at('step 5', 'the classification succeeded', classification.status, 'success');
    at('step 5', 'the classification needed no repair', classification.repairCount, 0);
    at('step 5', 'the category was applied to the task', envelope.task.category, classification.category);
    at('step 5', 'the priority was applied to the task', envelope.task.priority, classification.priority);

    const classificationId = classification.id;

    const attemptRows = await dataSource.query<ClassificationRow[]>(
      'SELECT * FROM ai_classifications WHERE task_id = $1',
      [taskId],
    );
    const attempt = attemptRows[0];

    at('the classification row', 'belongs to the task', attempt?.task_id, taskId);
    at('the classification row', 'succeeded', attempt?.status, 'success');
    at('the classification row', 'carries the category that was applied', attempt?.category, classification.category);
    at('the classification row', 'carries the priority that was applied', attempt?.priority, classification.priority);
    at(
      'the classification row',
      'carries the confidence that was reported',
      Number(attempt?.confidence),
      JOURNEY_ANSWER.confidence,
    );
    at('the classification row', 'needed no repair', attempt?.repair_count, 0);
    at('the classification row', 'names the model', (attempt?.model ?? '').length > 0, true);
    at('the classification row', 'names the prompt version', (attempt?.prompt_version ?? '').length > 0, true);
    at('the classification row', 'carries the input tokens', attempt?.input_tokens, JOURNEY_TOKENS.inputTokens);
    at('the classification row', 'carries the output tokens', attempt?.output_tokens, JOURNEY_TOKENS.outputTokens);

    const read = await request(server).get(`${TASKS}/${taskId}`).set('authorization', authorization);

    at('step 6', 'the task answers 200', read.status, 200);

    const readTask = read.body as TaskBody;

    at('step 6', 'the task carries the classified category', readTask.category, classification.category);
    at('step 6', 'the task carries the classified priority', readTask.priority, classification.priority);
    at('step 6', 'the task is still open', readTask.status, 'open');
    at('step 6', 'the task keeps its title', readTask.title, TITLE);
    at('step 6', 'the classification changed nothing else', readTask.description, DESCRIPTION);

    const history = await request(server).get(`${TASKS}/${taskId}/classifications`).set('authorization', authorization);

    at('step 7', 'the history answers 200', history.status, 200);

    const recorded = (history.body as { items: ClassificationBody[]; total: number }).items;

    at('step 7', 'the history holds one attempt', (history.body as { total: number }).total, 1);
    at('step 7', 'the attempt is the classification that was applied', recorded[0]?.id, classificationId);
    at('step 7', 'the attempt succeeded', recorded[0]?.status, 'success');
    at('step 7', 'the attempt carries the classified category', recorded[0]?.category, classification.category);
    at('step 7', 'the attempt names the model', (recorded[0]?.model ?? '').length > 0, true);
    at('step 7', 'the attempt names the prompt version', (recorded[0]?.promptVersion ?? '').length > 0, true);
    at('step 7', 'the attempt carries the input tokens', recorded[0]?.inputTokens, JOURNEY_TOKENS.inputTokens);
    at('step 7', 'the attempt carries the output tokens', recorded[0]?.outputTokens, JOURNEY_TOKENS.outputTokens);
    at('step 7', 'the attempt carries the elapsed time', recorded[0]?.durationMs !== null, true);

    const usage = await request(server).get(USAGE).set('authorization', authorization);

    at('step 8', 'the usage aggregate answers 200', usage.status, 200);

    const totals = (usage.body as UsageBody).totals;

    at('step 8', 'one attempt was counted', totals['attempts'], 1);
    at('step 8', 'one attempt succeeded', totals['succeeded'], 1);
    at('step 8', 'no attempt was repaired', totals['repaired'], 0);
    at('step 8', 'no attempt failed', totals['failed'], 0);
    at('step 8', 'the repair rate is zero', totals['repairRate'], 0);
    at('step 8', 'the input tokens are the ones the attempt reported', totals['inputTokens'], recorded[0]?.inputTokens);
    at(
      'step 8',
      'the output tokens are the ones the attempt reported',
      totals['outputTokens'],
      recorded[0]?.outputTokens,
    );

    const matching = await request(server)
      .get(`${TASKS}?category=${JOURNEY_ANSWER.category}`)
      .set('authorization', authorization);

    at('step 9', 'the listing answers 200', matching.status, 200);

    const matchingPage = matching.body as PageBody;

    at('step 9', 'the listing holds one task', matchingPage.total, 1);
    at('step 9', 'the listing holds the task that was created', matchingPage.items[0]?.id, taskId);

    const notMatching = await request(server).get(`${TASKS}?category=chore`).set('authorization', authorization);

    at('step 10', 'the listing answers 200', notMatching.status, 200);

    const emptyPage = notMatching.body as PageBody;

    at('step 10', 'the listing holds no task', emptyPage.total, 0);
    at('step 10', 'the listing holds an empty array', emptyPage.items, []);

    const amended = await request(server)
      .patch(`${TASKS}/${taskId}`)
      .set('authorization', authorization)
      .send({ status: 'in_progress' });

    at('step 11', 'the amendment answers 200', amended.status, 200);

    const amendedTask = amended.body as TaskBody;

    at('step 11', 'the task is in progress', amendedTask.status, 'in_progress');
    at('step 11', 'the task keeps its title', amendedTask.title, TITLE);
    at('step 11', 'the task keeps its classified category', amendedTask.category, classification.category);
    at('step 11', 'the task keeps its classified priority', amendedTask.priority, classification.priority);
    at(
      'step 11',
      'the task was changed later than it was created',
      Date.parse(amendedTask.updatedAt) > Date.parse(amendedTask.createdAt),
      true,
    );

    const amendedRows = await dataSource.query<TaskRow[]>('SELECT * FROM tasks WHERE id = $1', [taskId]);

    at(
      'the amended task row',
      'was created at the moment it was created',
      amendedRows[0]?.created_at.getTime(),
      createdRow?.created_at.getTime(),
    );
    at(
      'the amended task row',
      'was changed later than it was created',
      (amendedRows[0]?.updated_at.getTime() ?? 0) > (createdRow?.updated_at.getTime() ?? 0),
      true,
    );

    const refused = await request(server)
      .patch(`${TASKS}/${taskId}`)
      .set('authorization', authorization)
      .send({ status: 'archived' });

    at('step 12', 'the unknown status is refused with 400', refused.status, 400);

    const refusal = refused.body as ErrorBody;

    at('step 12', 'the refusal is a validation failure', refusal.code, 'validation_failed');
    at(
      'step 12',
      'the refusal names the status',
      (refusal.details ?? []).map((detail) => detail.field),
      ['status'],
    );

    const afterRefusal = await request(server).get(`${TASKS}/${taskId}`).set('authorization', authorization);

    at('step 13', 'the task answers 200', afterRefusal.status, 200);
    at('step 13', 'the task is still in progress', (afterRefusal.body as TaskBody).status, 'in_progress');

    const other = await createJourneyAccount(server, SECOND);

    at('step 14', 'the second account is registered', other.registrationStatus, 201);
    at('step 14', 'the second account logs in', other.loginStatus, 200);
    at('step 14', 'the second account is a different account', other.id === account.id, false);

    const otherRead = await request(server).get(`${TASKS}/${taskId}`).set('authorization', other.authorization);

    at('step 15', 'the second account is refused with 404', otherRead.status, 404);
    at('step 15', 'the refusal is a task that is not found', (otherRead.body as ErrorBody).code, 'task_not_found');

    const otherWrite = await request(server)
      .patch(`${TASKS}/${taskId}`)
      .set('authorization', other.authorization)
      .send({ status: 'done' });

    at('step 16', 'the second account is refused with 404', otherWrite.status, 404);
    at('step 16', 'the refusal is a task that is not found', (otherWrite.body as ErrorBody).code, 'task_not_found');

    const afterOther = await request(server).get(`${TASKS}/${taskId}`).set('authorization', authorization);

    at('step 17', 'the task answers 200', afterOther.status, 200);
    at('step 17', 'the task is still in progress', (afterOther.body as TaskBody).status, 'in_progress');
    at('step 17', 'the task keeps its title', (afterOther.body as TaskBody).title, TITLE);

    const workflow = await request(server)
      .post(WORKFLOWS)
      .set('authorization', authorization)
      .send({ name: 'The triage workflow', graph: JOURNEY_GRAPH });

    at('step 18', 'the workflow answers 201', workflow.status, 201);

    const owned = workflow.body as { id: string };

    at('step 18', 'the workflow carries an identifier', owned.id.length > 0, true);

    started().provider.scriptResult({ text: 'YES', usage: {} });
    started().provider.scriptResult({ text: 'YES', usage: {} });

    const run = await request(server)
      .post(`${WORKFLOWS}/${owned.id}/runs`)
      .set('authorization', authorization)
      .send({ taskId });

    at('step 19', 'the run answers 201', run.status, 201);

    const walked = run.body as { id: string; state: string; steps: { nodeId: string; answer: string }[] };

    at('step 19', 'the run completed', walked.state, 'completed');
    at('step 19', 'the run took two steps', walked.steps.length, 2);
    at('step 19', 'the first step asked the first node', walked.steps[0]?.nodeId, 'defect');
    at('step 19', 'the first step holds the answer the provider gave', walked.steps[0]?.answer, 'YES');

    const readRun = await request(server)
      .get(`${WORKFLOWS}/${owned.id}/runs/${walked.id}`)
      .set('authorization', authorization);

    at('step 20', 'the run answers 200', readRun.status, 200);
    at('step 20', 'the run holds its two steps', (readRun.body as { steps: unknown[] }).steps.length, 2);

    const report = await request(server).post(REPORTS).set('authorization', authorization).send({});

    at('step 21', 'the report answers 201', report.status, 201);

    const made = report.body as { id: string; file: string; byteSize: number };

    at('step 21', 'the report carries a link to its document', made.file.startsWith('/api/v1/reports/'), true);
    at('step 21', 'the report says how large its document is', made.byteSize > 0, true);

    const document = await request(server).get(made.file).set('authorization', authorization);

    at('step 22', 'the document answers 200', document.status, 200);
    at('step 22', 'the document is a PDF', document.headers['content-type'], 'application/pdf');
    at(
      'step 22',
      'the document begins as a PDF does',
      (document.body as Buffer).subarray(0, 5).toString('latin1'),
      '%PDF-',
    );

    const admitted = await request(server).post(JOBS).set('authorization', authorization).send({ kind: 'usage' });

    at('step 23', 'the work answers 202', admitted.status, 202);

    const job = admitted.body as { id: string; status: string };

    at('step 23', 'the work is waiting to be done', job.status, 'pending');

    let settled: { status: string; attempts: number; reportId: string | null } | undefined;

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const answer = await request(server).get(`${JOBS}/${job.id}`).set('authorization', authorization);

      settled = answer.body as { status: string; attempts: number; reportId: string | null };

      if (settled.status !== 'pending' && settled.status !== 'running') {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    at('step 24', 'the work is done', settled?.status, 'done');
    at('step 24', 'the work was done once', settled?.attempts, 1);
    at('step 24', 'the work names the report it made', settled?.reportId !== null, true);

    const deleted = await request(server).delete(`${TASKS}/${taskId}`).set('authorization', authorization);

    at('step 25', 'the deletion answers 204', deleted.status, 204);
    at('step 25', 'the deletion answers with no body', deleted.text, '');

    const gone = await request(server).get(`${TASKS}/${taskId}`).set('authorization', authorization);

    at('step 26', 'the task answers 404', gone.status, 404);
    at('step 26', 'the refusal is a task that is not found', (gone.body as ErrorBody).code, 'task_not_found');

    const finalListing = await request(server).get(TASKS).set('authorization', authorization);

    at('step 27', 'the listing answers 200', finalListing.status, 200);
    at('step 27', 'the listing holds no task', (finalListing.body as PageBody).total, 0);
    at('step 27', 'the listing holds an empty array', (finalListing.body as PageBody).items, []);

    const withoutCredential = await request(server).get(`${TASKS}/${taskId}`);

    at('the protected route without a credential', 'answers 401', withoutCredential.status, 401);
    at(
      'the protected route without a credential',
      'is refused as unauthorised',
      (withoutCredential.body as ErrorBody).code,
      'unauthorized',
    );

    at('the environment', 'the journey reached the real test database', dataSource.options.database, 'strata_test');
    at('the environment', 'the journey reached the real test database', dataSource.options.type, 'postgres');
    at(
      'the environment',
      'the provider was asked once per decision and once for the classification',
      started().provider.requests().length,
      3,
    );
    at('the environment', 'the production adapter was never built', adapterWasBuilt(), false);

    await dataSource.query('DELETE FROM users WHERE id = ANY($1)', [[account.id, other.id]]);

    at('the journey', 'left no task behind', await countOf('tasks'), 0);
    at('the journey', 'left no account behind', await countOf('users'), 0);
    at('the journey', 'left no attempt behind', await countOf('ai_classifications'), 0);
  });
});
