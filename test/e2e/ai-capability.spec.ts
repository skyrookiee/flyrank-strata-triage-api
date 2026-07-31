import { registerAiSuite } from '../support/ai-suite';
import type { AiCaller, AiResponse } from '../support/ai-suite';
import { NetworkAccessBlockedError } from '../support/network-guard';

process.env['LOG_LEVEL'] = 'info';
process.env['AI_RATE_LIMIT_PER_MINUTE'] = '20';
process.env['AI_MAX_CONCURRENCY'] = '4';

const TASKS = '/api/v1/tasks';
const USAGE = '/api/v1/ai/usage';
const UNKNOWN_ID = '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const PROMPT_VERSION = 'strata-classify-task.v1';
const LIMIT = 20;

const VALID_ANSWER = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.94,
  reason: 'The cart totals endpoint dereferences a null total.',
  suggestedLabels: ['payments', 'regression'],
});

const PROVIDER_MARKER = 'strata-exclusive-provider-answer-7f3a';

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
  readonly reason: string | null;
  readonly suggestedLabels: string[];
  readonly status: string;
  readonly failureReason: string | null;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
  readonly repairCount: number;
  readonly createdAt: string;
}

interface Envelope {
  readonly classification: ClassificationBody;
  readonly task: TaskBody;
}

interface HistoryBody {
  readonly items: ClassificationBody[];
  readonly total: number;
}

interface UsageBody {
  readonly totals: Record<string, number>;
  readonly period: { readonly from: string; readonly to: string };
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

const suite = registerAiSuite();

describe('the AI triage capability over HTTP', () => {
  async function aTask(caller: AiCaller, title = 'Checkout returns 500 on an empty cart'): Promise<TaskBody> {
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title, description: 'Reproduced on staging' },
    });

    expect(created.status).toBe(201);

    return created.body as unknown as TaskBody;
  }

  function classify(caller: AiCaller, taskId: string, body?: unknown): Promise<AiResponse> {
    return suite().call('post', `${TASKS}/${taskId}/classify`, {
      authorization: caller.authorization,
      ...(body === undefined ? {} : { body }),
    });
  }

  async function historyOf(caller: AiCaller, taskId: string): Promise<ClassificationBody[]> {
    const response = await suite().call('get', `${TASKS}/${taskId}/classifications`, {
      authorization: caller.authorization,
    });

    expect(response.status).toBe(200);

    return (response.body as unknown as HistoryBody).items;
  }

  function anAnswer(inputTokens = 812, outputTokens = 64): void {
    suite().provider.scriptResult({ text: VALID_ANSWER, usage: { inputTokens, outputTokens } });
  }

  describe('the workflow', () => {
    it('classifies a task, applies the answer to it, records the attempt and reports the usage', async () => {
      const caller = await suite().register('workflow@example.com');
      const task = await aTask(caller);

      expect(task.category).toBeNull();
      expect(task.priority).toBeNull();

      anAnswer();

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(200);

      const envelope = classified.body as unknown as Envelope;

      expect(['bug', 'feature', 'chore', 'research', 'other']).toContain(envelope.classification.category);
      expect(['low', 'medium', 'high']).toContain(envelope.classification.priority);
      expect(envelope.task.category).toBe(envelope.classification.category);
      expect(envelope.task.priority).toBe(envelope.classification.priority);
      expect(suite().provider.requests()).toHaveLength(1);

      const read = await suite().call('get', `${TASKS}/${task.id}`, { authorization: caller.authorization });
      const persisted = read.body as unknown as TaskBody;

      expect(read.status).toBe(200);
      expect(persisted.category).toBe(envelope.classification.category);
      expect(persisted.priority).toBe(envelope.classification.priority);
      expect(persisted.title).toBe(task.title);
      expect(persisted.description).toBe(task.description);
      expect(persisted.status).toBe('open');
      expect(new Date(persisted.updatedAt).getTime()).toBeGreaterThan(new Date(persisted.createdAt).getTime());

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('success');
      expect(attempts[0]?.model).toBe(envelope.classification.model);
      expect(attempts[0]?.promptVersion).toBe(PROMPT_VERSION);
      expect(attempts[0]?.inputTokens).toBe(812);
      expect(attempts[0]?.outputTokens).toBe(64);
      expect(attempts[0]?.durationMs).not.toBeNull();
      expect(attempts[0]?.repairCount).toBe(0);

      const usage = await suite().call('get', USAGE, { authorization: caller.authorization });
      const totals = (usage.body as unknown as UsageBody).totals;

      expect(usage.status).toBe(200);
      expect(totals['attempts']).toBe(1);
      expect(totals['succeeded']).toBe(1);
      expect(totals['repairRate']).toBe(0);
    });

    it('answers a classification that needed a repair with the repaired status and the summed counts', async () => {
      const caller = await suite().register('repaired@example.com');
      const task = await aTask(caller);

      suite().provider.scriptResult({ text: 'this is not an answer', usage: { inputTokens: 40, outputTokens: 5 } });
      anAnswer(100, 10);

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(200);

      const envelope = classified.body as unknown as Envelope;

      expect(envelope.classification.status).toBe('repaired');
      expect(envelope.classification.repairCount).toBe(1);
      expect(envelope.classification.inputTokens).toBe(140);
      expect(envelope.classification.outputTokens).toBe(15);
      expect(suite().provider.requests()).toHaveLength(2);

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('repaired');
      expect(attempts[0]?.repairCount).toBe(1);
      expect(attempts[0]?.inputTokens).toBe(140);
      expect(attempts[0]?.outputTokens).toBe(15);
    });

    it('keeps the newest classification on the task and holds both attempts newest first', async () => {
      const caller = await suite().register('twice@example.com');
      const task = await aTask(caller);

      suite().provider.scriptResult({
        text: JSON.stringify({
          category: 'bug',
          priority: 'high',
          confidence: 0.9,
          reason: 'the first answer',
          suggestedLabels: [],
        }),
        usage: { inputTokens: 10, outputTokens: 5 },
      });
      suite().provider.scriptResult({
        text: JSON.stringify({
          category: 'chore',
          priority: 'low',
          confidence: 0.8,
          reason: 'the second answer',
          suggestedLabels: [],
        }),
        usage: { inputTokens: 10, outputTokens: 5 },
      });

      await classify(caller, task.id);
      await classify(caller, task.id);

      const read = await suite().call('get', `${TASKS}/${task.id}`, { authorization: caller.authorization });
      const persisted = read.body as unknown as TaskBody;

      expect(persisted.category).toBe('chore');
      expect(persisted.priority).toBe('low');

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(2);
      expect(attempts[0]?.category).toBe('chore');
      expect(attempts[1]?.category).toBe('bug');
    });
  });

  describe('the failure taxonomy', () => {
    it('refuses an answer that stayed invalid with the invalid output and leaves the task untouched', async () => {
      const caller = await suite().register('invalid@example.com');
      const task = await aTask(caller);

      suite().provider.scriptResult({
        text: `{"note":"${PROVIDER_MARKER}"}`,
        usage: { inputTokens: 40, outputTokens: 5 },
      });
      suite().provider.scriptResult({
        text: `{"note":"${PROVIDER_MARKER}"}`,
        usage: { inputTokens: 40, outputTokens: 5 },
      });

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(422);
      expect((classified.body as unknown as ErrorBody).code).toBe('ai_invalid_output');
      expect(suite().provider.requests()).toHaveLength(2);
      expect(classified.text).not.toContain(PROVIDER_MARKER);

      const read = await suite().call('get', `${TASKS}/${task.id}`, { authorization: caller.authorization });
      const persisted = read.body as unknown as TaskBody;

      expect(persisted.category).toBeNull();
      expect(persisted.priority).toBeNull();

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('failed');
      expect(attempts[0]?.failureReason).toBe('invalid_output');
      expect(attempts[0]?.category).toBeNull();
      expect(attempts[0]?.priority).toBeNull();
      expect(attempts[0]?.confidence).toBeNull();
      expect(attempts[0]?.reason).toBeNull();
      expect(attempts[0]?.suggestedLabels).toEqual([]);
      expect(attempts[0]?.durationMs).not.toBeNull();
    });

    it('answers a provider that never answered with the provider timeout', async () => {
      const caller = await suite().register('timeout@example.com');
      const task = await aTask(caller);

      suite().provider.scriptTimeout();

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(504);
      expect((classified.body as unknown as ErrorBody).code).toBe('ai_provider_timeout');
      expect(suite().provider.requests()).toHaveLength(1);

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('failed');
      expect(attempts[0]?.failureReason).toBe('timeout');
    });

    it('answers an unreachable provider with the provider being unavailable', async () => {
      const caller = await suite().register('unavailable@example.com');
      const task = await aTask(caller);

      suite().provider.scriptUnavailable();

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(503);
      expect((classified.body as unknown as ErrorBody).code).toBe('ai_provider_unavailable');
      expect(suite().provider.requests()).toHaveLength(1);

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('failed');
      expect(attempts[0]?.failureReason).toBe('unavailable');
    });

    it('answers a throttled provider with the provider being unavailable and a wait', async () => {
      const caller = await suite().register('throttled@example.com');
      const task = await aTask(caller);

      suite().provider.scriptThrottle(4000);

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(503);
      expect((classified.body as unknown as ErrorBody).code).toBe('ai_provider_unavailable');
      expect(classified.headers['retry-after']).toBe('4');
      expect(suite().provider.requests()).toHaveLength(1);

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('failed');
      expect(attempts[0]?.failureReason).toBe('throttled');
    });

    it('answers a rejected credential with the provider being unavailable, and asks once', async () => {
      const caller = await suite().register('rejected@example.com');
      const task = await aTask(caller);

      suite().provider.scriptRejectedCredential();

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(503);
      expect((classified.body as unknown as ErrorBody).code).toBe('ai_provider_unavailable');
      expect(suite().provider.requests()).toHaveLength(1);

      const attempts = await historyOf(caller, task.id);

      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('failed');
      expect(attempts[0]?.failureReason).toBe('credential_rejected');
    });
  });

  describe('the paths that reach no provider', () => {
    it('refuses a task the caller does not own and asks the provider for nothing', async () => {
      const owner = await suite().register('owner@example.com');
      const other = await suite().register('other@example.com');
      const task = await aTask(owner);

      const classified = await classify(other, task.id);

      expect(classified.status).toBe(404);
      expect((classified.body as unknown as ErrorBody).code).toBe('task_not_found');
      expect(suite().provider.requests()).toHaveLength(0);
    });

    it('refuses an identifier that does not exist and asks the provider for nothing', async () => {
      const caller = await suite().register('unknown@example.com');

      const classified = await classify(caller, UNKNOWN_ID);

      expect(classified.status).toBe(404);
      expect((classified.body as unknown as ErrorBody).code).toBe('task_not_found');
      expect(suite().provider.requests()).toHaveLength(0);
    });

    it('refuses a malformed override, names the offending field and asks the provider for nothing', async () => {
      const caller = await suite().register('override@example.com');
      const task = await aTask(caller);

      const classified = await classify(caller, task.id, { title: 'x'.repeat(201) });
      const body = classified.body as unknown as ErrorBody;

      expect(classified.status).toBe(400);
      expect(body.code).toBe('validation_failed');
      expect(body.details?.map((detail) => detail.field)).toEqual(['title']);
      expect(suite().provider.requests()).toHaveLength(0);
    });

    it('refuses a request with no credential and asks the provider for nothing', async () => {
      const caller = await suite().register('anonymous@example.com');
      const task = await aTask(caller);

      const classified = await suite().call('post', `${TASKS}/${task.id}/classify`);

      expect(classified.status).toBe(401);
      expect((classified.body as unknown as ErrorBody).code).toBe('unauthorized');
      expect(suite().provider.requests()).toHaveLength(0);
    });
  });

  describe('the controls', () => {
    it('answers every classification with the fallback while the capability is off and leaves the task capability working', async () => {
      const caller = await suite().register('disabled@example.com');
      const task = await aTask(caller);

      suite().switchCapability(false);

      const classified = await classify(caller, task.id);
      const body = classified.body as unknown as Envelope;

      expect(classified.status).toBe(200);
      expect(body.classification.category).toBe('other');
      expect(body.classification.priority).toBe('medium');
      expect(body.classification.model).toBe('');
      expect(body.task.category).toBe('other');
      expect(body.task.priority).toBe('medium');
      expect(suite().provider.requests()).toHaveLength(0);

      const created = await suite().call('post', TASKS, {
        authorization: caller.authorization,
        body: { title: 'A task created while the capability is off' },
      });
      const listed = await suite().call('get', TASKS, { authorization: caller.authorization });

      expect(created.status).toBe(201);
      expect(listed.status).toBe(200);
    });

    it('keeps at most four provider calls in flight and answers every request', async () => {
      const caller = await suite().register('ceiling@example.com');
      const tasks = [
        await aTask(caller),
        await aTask(caller),
        await aTask(caller),
        await aTask(caller),
        await aTask(caller),
      ];

      for (let index = 0; index < tasks.length; index += 1) {
        suite().provider.scriptResult({ text: VALID_ANSWER, usage: { inputTokens: 10, outputTokens: 5 } }, 150);
      }

      const responses = await Promise.all(tasks.map((task) => classify(caller, task.id)));

      expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
      expect(suite().provider.maximumConcurrency()).toBe(4);
      expect(suite().provider.requests()).toHaveLength(5);
    });

    it('refuses the twenty-first classification of one account and serves another account', async () => {
      const caller = await suite().register('limited@example.com');
      const other = await suite().register('other-account@example.com');
      const task = await aTask(caller);
      const otherTask = await aTask(other);

      for (let index = 0; index < LIMIT + 1; index += 1) {
        anAnswer(10, 5);
      }

      for (let index = 0; index < LIMIT; index += 1) {
        const served = await classify(caller, task.id);

        expect(served.status).toBe(200);
      }

      const refused = await classify(caller, task.id);
      const served = await classify(other, otherTask.id);

      expect(refused.status).toBe(429);
      expect((refused.body as unknown as ErrorBody).code).toBe('rate_limited');
      expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(served.status).toBe(200);
      expect(suite().provider.requests()).toHaveLength(LIMIT + 1);
    });
  });

  describe('the safety of the run', () => {
    it('keeps the provider answer, the credential and the token out of the bodies, the log and the ledger', async () => {
      const caller = await suite().register('safety@example.com');
      const task = await aTask(caller);

      suite().provider.scriptResult({
        text: `{"note":"${PROVIDER_MARKER}"}`,
        usage: { inputTokens: 40, outputTokens: 5 },
      });
      suite().provider.scriptResult({
        text: `{"note":"${PROVIDER_MARKER}"}`,
        usage: { inputTokens: 40, outputTokens: 5 },
      });

      const classified = await classify(caller, task.id);

      expect(classified.status).toBe(422);

      const credential = suite().providerCredential();
      const bodies = suite().bodies();
      const log = suite().logBuffer();
      const tokens = suite().tokens();
      const issued = suite().issuedBodies();

      expect(bodies.length).toBeGreaterThan(0);
      expect(log).toContain('/api/v1/tasks');
      expect(issued.length).toBe(tokens.length);

      for (const body of issued) {
        expect(tokens.some((token) => body.includes(token))).toBe(true);
      }

      for (const body of bodies) {
        expect(body).not.toContain(PROVIDER_MARKER);
        if (credential !== undefined) {
          expect(body).not.toContain(credential);
        }
        for (const token of tokens) {
          expect(body).not.toContain(token);
        }
      }

      expect(log).not.toContain(PROVIDER_MARKER);
      if (credential !== undefined) {
        expect(log).not.toContain(credential);
      }
      for (const token of tokens) {
        expect(log).not.toContain(token);
      }

      const rows = await suite().attempts();

      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        for (const value of Object.values(row)) {
          const text = value === null ? '' : typeof value === 'string' ? value : (JSON.stringify(value) ?? '');

          expect(text).not.toContain(PROVIDER_MARKER);
        }
      }
    });

    it('shows each account only the attempts of its own tasks', async () => {
      const ada = await suite().register('ada@example.com');
      const grace = await suite().register('grace@example.com');
      const adaTask = await aTask(ada);
      const graceTask = await aTask(grace);

      anAnswer(10, 5);
      anAnswer(20, 6);

      await classify(ada, adaTask.id);
      await classify(grace, graceTask.id);

      expect(await historyOf(ada, adaTask.id)).toHaveLength(1);
      expect(await historyOf(grace, graceTask.id)).toHaveLength(1);

      const crossOwner = await suite().call('get', `${TASKS}/${graceTask.id}/classifications`, {
        authorization: ada.authorization,
      });

      expect(crossOwner.status).toBe(404);
      expect((crossOwner.body as unknown as ErrorBody).code).toBe('task_not_found');

      const adaUsage = await suite().call('get', USAGE, { authorization: ada.authorization });
      const graceUsage = await suite().call('get', USAGE, { authorization: grace.authorization });

      expect((adaUsage.body as unknown as UsageBody).totals['attempts']).toBe(1);
      expect((graceUsage.body as unknown as UsageBody).totals['attempts']).toBe(1);
    });

    it('fails at the guard rather than at the network when something reaches for the provider', () => {
      expect(() => fetch('https://api.openai.com/v1/chat/completions')).toThrow(NetworkAccessBlockedError);
    });
  });
});
