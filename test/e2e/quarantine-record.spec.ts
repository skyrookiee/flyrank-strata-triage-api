import { registerAiSuite } from '../support/ai-suite';

process.env['LOG_LEVEL'] = 'info';

const TASKS = '/api/v1/tasks';

const SENTINEL = 'SENTINEL-PROVIDER-PAYLOAD-4c71';

const EVENT = 'ai_answer_quarantined';

const suite = registerAiSuite();

interface AttemptRow {
  readonly id: string;
  readonly model: string;
  readonly prompt_version: string;
}

describe('the quarantine record', () => {
  it('names the attempt, the model, the prompt version and the rules the answer broke', async () => {
    const caller = await suite().register('quarantine@example.com');
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the quarantine case made', description: 'It was made to be classified.' },
    });

    expect(created.status).toBe(201);

    const taskId = (created.body as { id: string }).id;

    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });

    const refused = await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization });

    expect(refused.status).toBe(422);

    const attempts = (await suite().attempts()) as unknown as AttemptRow[];

    expect(attempts).toHaveLength(1);

    const log = suite().logBuffer();

    expect(log).toContain(EVENT);
    expect(log).toContain(attempts[0]!.id);
    expect(log).toContain(attempts[0]!.model);
    expect(log).toContain(attempts[0]!.prompt_version);
    expect(log).toContain('is not an allowed member');
  });

  it('carries no part of the provider answer', async () => {
    const caller = await suite().register('leakage@example.com');
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the leakage case made', description: 'It was made to be classified.' },
    });

    const taskId = (created.body as { id: string }).id;

    suite().provider.scriptResult({
      text: `{"${SENTINEL}":"${SENTINEL}"}`,
      usage: { inputTokens: 40, outputTokens: 5 },
    });
    suite().provider.scriptResult({
      text: `{"${SENTINEL}":"${SENTINEL}"}`,
      usage: { inputTokens: 40, outputTokens: 5 },
    });

    const before = suite().logBuffer().length;

    const refused = await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization });

    expect(refused.status).toBe(422);

    const written = suite().logBuffer().slice(before);

    expect(written).toContain(EVENT);
    expect(written).not.toContain(SENTINEL);
  });

  it('writes nothing when the answer is accepted', async () => {
    const caller = await suite().register('accepted@example.com');
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the accepted case made', description: 'It was made to be classified.' },
    });

    const taskId = (created.body as { id: string }).id;

    suite().provider.scriptResult({
      text: JSON.stringify({
        category: 'bug',
        priority: 'high',
        confidence: 0.9,
        reason: 'The cart totals endpoint dereferences a null total.',
        suggestedLabels: ['payments'],
      }),
      usage: { inputTokens: 40, outputTokens: 5 },
    });

    const before = suite().logBuffer().length;

    const classified = await suite().call('post', `${TASKS}/${taskId}/classify`, {
      authorization: caller.authorization,
    });

    expect(classified.status).toBe(200);

    const written = suite().logBuffer().slice(before);

    expect(written).not.toContain(EVENT);
  });
});
