import { readFileSync } from 'node:fs';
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

async function theQuarantineRecord(
  matches: (record: Record<string, unknown>) => boolean,
): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const lines = readFileSync(suite().quarantineFile(), 'utf8')
        .split('\n')
        .filter((line) => line.trim().length > 0);

      for (const line of lines) {
        const record = JSON.parse(line) as Record<string, unknown>;

        if (matches(record)) {
          return record;
        }
      }
    } catch {
                                                         
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error('the quarantine record was never written');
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

  it('writes the input when the operator asks for the full record', async () => {
    const caller = await suite().register('full-record@example.com');
    const title = 'A task the full record case made';
    const description = 'It was made to be classified.';
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title, description },
    });

    const taskId = (created.body as { id: string }).id;

    suite().switchQuarantine('full');
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });

    const refused = await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization });

    expect(refused.status).toBe(422);

    const record = await theQuarantineRecord((candidate) => candidate['input'] !== undefined);

    expect(record['input']).toEqual({ title, description });
    expect(record['rawOutput']).toBe(`{"note":"${SENTINEL}"}`);
  });

  it('makes one call when the budget allows only one', async () => {
    const caller = await suite().register('budget@example.com');
    const created = await suite().call('post', TASKS, {
      authorization: caller.authorization,
      body: { title: 'A task the budget case made', description: 'It was made to be classified.' },
    });

    const taskId = (created.body as { id: string }).id;

    suite().switchCallBudget(1);
    suite().provider.scriptResult({ text: `{"note":"${SENTINEL}"}`, usage: { inputTokens: 40, outputTokens: 5 } });

    const refused = await suite().call('post', `${TASKS}/${taskId}/classify`, { authorization: caller.authorization });

    expect(refused.status).toBe(422);
    expect(suite().provider.requests()).toHaveLength(1);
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
