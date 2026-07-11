import { registerAiSuite } from '../support/ai-suite';
import type { AiResponse } from '../support/ai-suite';

   
                                            
  
                                                                            
                                                                          
                                                                             
                                                                             
                                                                             
               
   

process.env['LOG_LEVEL'] = 'info';

const SENTINEL = 'SENTINEL-PROVIDER-PAYLOAD-9f3a';

const TASKS = '/api/v1/tasks';
const ME = '/api/v1/auth/me';
const USAGE = '/api/v1/ai/usage';

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

interface Failure {
  readonly code: string;
  readonly status: number;
  readonly body: ErrorBody;
}

const suite = registerAiSuite();

const PUBLISHED_FAILURES: readonly { code: string; status: number; field: string | null }[] = [
  { code: 'validation_failed', status: 400, field: 'title' },
  { code: 'unauthorized', status: 401, field: null },
  { code: 'invalid_credentials', status: 401, field: null },
  { code: 'task_not_found', status: 404, field: null },
  { code: 'route_not_found', status: 404, field: null },
  { code: 'payload_too_large', status: 413, field: null },
  { code: 'ai_invalid_output', status: 422, field: null },
  { code: 'ai_disabled', status: 503, field: null },
];

describe('the leakage sweep', () => {
  const failures: Failure[] = [];

  function record(response: AiResponse): Failure {
    const body = response.body as unknown as ErrorBody;
    const failure: Failure = { code: body.code, status: response.status, body };

    failures.push(failure);

    return failure;
  }

  it('keeps the provider payload out of the responses, the log and the ledger', async () => {
    const caller = await suite().register('sweep@example.com');
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the sweep made', description: 'The sweep made this task to classify it.' },
    });

    expect(created.status).toBe(201);

    const taskId = (created.body as { id: string }).id;

    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });

    const classified = record(
      await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization }),
    );

    expect(classified.status).toBe(422);
    expect(classified.body.code).toBe('ai_invalid_output');

    await suite().call('get', '/api/v1');
    await suite().call('get', '/api/v1/health');
    await suite().call('get', '/api/v1/health/ready');
    await suite().call('get', ME, { authorization: caller.authorization });
    await suite().call('get', TASKS, { authorization: caller.authorization });
    await suite().call('get', `${TASKS}/${taskId}`, { authorization: caller.authorization });
    await suite().call('patch', `${TASKS}/${taskId}`, {
      authorization: caller.authorization,
      body: { status: 'in_progress' },
    });
    await suite().call('get', `${TASKS}/${taskId}/classifications`, { authorization: caller.authorization });
    await suite().call('get', USAGE, { authorization: caller.authorization });

    for (const body of suite().bodies()) {
      expect(body).not.toContain(SENTINEL);
    }

    expect(suite().logBuffer()).not.toContain(SENTINEL);

    const rows = await suite().attempts();

    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      for (const value of Object.values(row)) {
        const text = value === null ? '' : typeof value === 'string' ? value : (JSON.stringify(value) ?? '');

        expect(text).not.toContain(SENTINEL);
      }
    }
  });

  it('keeps the credential and the token out of the responses and the log', async () => {
    const caller = await suite().register('credentials@example.com');
    const credential = process.env['OPENAI_API_KEY'];

    await suite().call('get', ME, { authorization: caller.authorization });
    await suite().call('get', TASKS, { authorization: caller.authorization });

    const bodies = suite().bodies().join('\n');
    const log = suite().logBuffer();

    if (credential !== undefined) {
      expect(bodies).not.toContain(credential);
      expect(log).not.toContain(credential);
    }
    expect(bodies).not.toContain(caller.token);
    expect(log).not.toContain(caller.token);
    expect(bodies).not.toContain(`Bearer ${caller.token}`);
    expect(log).not.toContain(`Bearer ${caller.token}`);
  });

  it('answers every published failure with an envelope that leaks nothing', async () => {
    const caller = await suite().register('failures@example.com');
    const credential = process.env['OPENAI_API_KEY'];
    const secret = process.env['JWT_SECRET'];

    const failed: Failure[] = [];

    failed.push(
      record(
        await suite().call('post', TASKS, { authorization: caller.authorization, body: { title: 'x'.repeat(201) } }),
      ),
      record(await suite().call('get', TASKS)),
      record(
        await suite().call('get', `${TASKS}/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f`, {
          authorization: caller.authorization,
        }),
      ),
      record(await suite().call('get', '/api/v1/nothing')),
      record(
        await suite().call('post', '/api/v1/auth/login', {
          body: { email: 'nobody@example.com', password: 'a-long-enough-password' },
        }),
      ),
      record(
        await suite().call('post', TASKS, { authorization: caller.authorization, body: { title: 'x'.repeat(70_000) } }),
      ),
    );

    const task = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the failure sweep made' },
    });
    const taskId = (task.body as { id: string }).id;

    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });

    failed.push(
      record(await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization })),
    );

    suite().switchCapability(false);

    failed.push(
      record(
        await suite().call('post', `${TASKS}/${taskId}/decisions`, {
          authorization: caller.authorization,
          body: { question: 'Is this a defect rather than a feature request?' },
        }),
      ),
    );

    suite().switchCapability(true);

    expect(failed.map((failure) => `${failure.status} ${failure.code}`)).toEqual(
      expect.arrayContaining(PUBLISHED_FAILURES.map((published) => `${published.status} ${published.code}`)),
    );

    for (const failure of failed) {
      const message = failure.body.message;

      expect(message).not.toMatch(/^\s*at\s/m);
      expect(message).not.toMatch(/^Error:/m);
      expect(message).not.toMatch(/[\w-]+\.[a-z]+:\d+/i);
      expect(message).not.toMatch(/\bSELECT\b/i);
      expect(message).not.toMatch(/\bINSERT INTO\b/i);
      expect(message).not.toMatch(/\bUPDATE\s/i);
      expect(message).not.toMatch(/\bDELETE FROM\b/i);
      expect(message).not.toMatch(/relation "/i);

      if (credential !== undefined) {
        expect(message).not.toContain(credential);
      }
      if (secret !== undefined) {
        expect(message).not.toContain(secret);
      }

      if (failure.body.details !== null) {
        for (const detail of failure.body.details) {
          expect(detail.field.length).toBeGreaterThan(0);
          expect(detail.message).not.toMatch(/^\s*at\s/m);
          expect(detail.message).not.toMatch(/[\w-]+\.[a-z]+:\d+/i);
          expect(detail.message).not.toMatch(/\bSELECT\b/i);
        }
      }
    }

    const validation = failed.find((failure) => failure.code === 'validation_failed');

    expect(validation?.body.details?.map((detail) => detail.field)).toEqual(['title']);
    for (const failure of failed.filter((entry) => entry.code !== 'validation_failed')) {
      expect(failure.body.details).toBeNull();
    }
  });
});
