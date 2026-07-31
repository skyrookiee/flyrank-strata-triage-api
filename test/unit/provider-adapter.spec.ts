import {
  ProviderAdapter,
  computeRetryDelayMs,
  retryDelayBaseMs,
} from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { ProviderFailureError } from '../../src/capabilities/ai-triage/provider/provider-failure.error';
import { ProviderRequestTimeoutError } from '../../src/capabilities/ai-triage/provider/provider-transport';
import type {
  ProviderTransport,
  ProviderTransportRequest,
  ProviderTransportResponse,
} from '../../src/capabilities/ai-triage/provider/provider-transport';
import type { ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';

const CREDENTIAL = 'a-provider-credential';

class ScriptedTransport {
  readonly requests: ProviderTransportRequest[] = [];

  private readonly answers: (ProviderTransportResponse | Error)[] = [];

  answer(status: number, body: string, headers: Record<string, string> = {}): void {
    this.answers.push({ status, headers, body });
  }

  refuse(error: Error): void {
    this.answers.push(error);
  }

  lastRequest(): ProviderTransportRequest {
    const last = this.requests[this.requests.length - 1];

    if (last === undefined) {
      throw new Error('the transport was not asked anything');
    }

    return last;
  }

  readonly send: ProviderTransport = (request: ProviderTransportRequest) => {
    this.requests.push(request);

    const answer = this.answers.shift();

    if (answer === undefined) {
      return Promise.reject(new Error('the scripted transport has no answer left'));
    }

    if (answer instanceof Error) {
      return Promise.reject(answer);
    }

    return Promise.resolve(answer);
  };
}

function settings(overrides: Partial<AiSettings> = {}): AiSettings {
  return {
    enabled: true,
    mode: 'remote',
    baseUrl: 'https://provider.example/v1',
    apiKey: CREDENTIAL,
    model: 'a-model',
    reasoningEffort: undefined,
    maxOutputTokens: 4000,
    maxInputTokens: 8000,
    attemptTimeoutMs: 10_000,
    totalTimeoutMs: 20_000,
    maxRetries: 0,
    maxConcurrency: 4,
    rateLimitPerMinute: 20,
    ...overrides,
  };
}

function request(overrides: Partial<ProviderRequest> = {}): ProviderRequest {
  return {
    kind: 'classification',
    systemPrompt: 'the system instructions',
    userPrompt: 'the task text',
    model: 'a-model',
    reasoningEffort: '',
    maxOutputTokens: 4000,
    timeoutMs: 10_000,
    ...overrides,
  };
}

function answerBody(content: string, identifier: string | null = 'chatcmpl-1'): string {
  return JSON.stringify({
    ...(identifier === null ? {} : { id: identifier }),
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 11, completion_tokens: 7 },
  });
}

async function rejection(promise: Promise<unknown>): Promise<ProviderFailureError> {
  try {
    await promise;
  } catch (error) {
    return error as ProviderFailureError;
  }

  throw new Error('the call resolved but a failure was expected');
}

describe('the provider request the adapter builds', () => {
  it('gives the six members of the port request to the provider', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    await adapter.complete(request());

    const sent = transport.lastRequest();

    expect(sent.body).toEqual({
      model: 'a-model',
      messages: [
        { role: 'system', content: 'the system instructions' },
        { role: 'user', content: 'the task text' },
      ],
      max_tokens: 4000,
    });
    expect(sent.timeoutMs).toBe(10_000);
    expect(sent.url).toBe('https://provider.example/v1/chat/completions');
  });

  it('omits the reasoning split when the reasoning effort is unset', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    await adapter.complete(request({ reasoningEffort: '' }));

    expect(transport.lastRequest().body).not.toHaveProperty('reasoning_effort');
  });

  it('sends the reasoning split when the reasoning effort is configured', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    await adapter.complete(request({ reasoningEffort: 'high' }));

    expect(transport.lastRequest().body['reasoning_effort']).toBe('high');
  });

  it('sends the configured sampling temperature', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ temperature: 0.2 }), transport.send);
    await adapter.complete(request());

    expect(transport.lastRequest().body['temperature']).toBe(0.2);
  });

  it('reads an answer whose content is a list of text parts', async () => {
    const transport = new ScriptedTransport();
    transport.answer(
      200,
      JSON.stringify({
        id: 'chatcmpl-2',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: [
                { type: 'text', text: 'the ' },
                { type: 'image', image_url: 'ignored' },
                { type: 'text', text: 'answer' },
              ],
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 11, completion_tokens: 7 },
      }),
    );

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.text).toBe('the answer');
  });
});

describe('the failure the adapter reports', () => {
  const answers: {
    status: number;
    failureClass: string;
    retryable: boolean;
  }[] = [
    { status: 401, failureClass: 'credential_rejected', retryable: false },
    { status: 403, failureClass: 'credential_rejected', retryable: false },
    { status: 429, failureClass: 'throttled', retryable: true },
    { status: 500, failureClass: 'unavailable', retryable: true },
    { status: 503, failureClass: 'unavailable', retryable: true },
    { status: 400, failureClass: 'unavailable', retryable: false },
  ];

  it.each(answers)('turns an answer of $status into a $failureClass failure', async (answer) => {
    const transport = new ScriptedTransport();
    transport.answer(answer.status, '');

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error).toBeInstanceOf(ProviderFailureError);
    expect(error.failure.class).toBe(answer.failureClass);
    expect(error.failure.retryable).toBe(answer.retryable);
    expect(transport.requests).toHaveLength(1);
  });

  it('turns a refused connection into a retryable unavailability', async () => {
    const transport = new ScriptedTransport();
    transport.refuse(new Error('the connection was refused'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(true);
  });

  it('turns a request that ran out of time into a retryable timeout', async () => {
    const transport = new ScriptedTransport();
    transport.refuse(new ProviderRequestTimeoutError());

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('timeout');
    expect(error.failure.retryable).toBe(true);
  });

  it('turns an answer with no answer body into an unavailability that is not retried', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, JSON.stringify({ id: 'chatcmpl-1', choices: [] }));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
  });

  it('turns an answer that is not JSON into an unavailability', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, 'not JSON at all');

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
  });

  it('turns an answer that is not an object into an unavailability', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, 'null');

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
  });

  it('carries the wait the provider asked for on a throttled answer', async () => {
    const transport = new ScriptedTransport();
    transport.answer(429, '', { 'retry-after': '2' });

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('throttled');
    expect(error.failure.retryAfterMs).toBe(2_000);
  });

  it('carries the wait a provider gave as a date', async () => {
    const transport = new ScriptedTransport();
    transport.answer(429, '', { 'retry-after': new Date(Date.now() + 5_000).toUTCString() });

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.retryAfterMs).toBeGreaterThan(0);
    expect(error.failure.retryAfterMs).toBeLessThanOrEqual(5_000);
  });

  it('carries no wait when the provider asked for none it can be read from', async () => {
    const transport = new ScriptedTransport();
    transport.answer(429, '', { 'retry-after': 'soon' });

    const adapter = new ProviderAdapter(settings(), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('throttled');
    expect(error.failure.retryAfterMs).toBeUndefined();
  });

  it('retries a failure that is retryable', async () => {
    const transport = new ScriptedTransport();
    transport.answer(503, '');
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ maxRetries: 1 }), transport.send);
    const result = await adapter.complete(request());

    expect(transport.requests).toHaveLength(2);
    expect(result.text).toBe('the answer');
  });

  it('gives up with a timeout when the wait before the retry would outlive the budget', async () => {
    const transport = new ScriptedTransport();
    transport.answer(503, '');

    const adapter = new ProviderAdapter(
      settings({ maxRetries: 2, attemptTimeoutMs: 50, totalTimeoutMs: 100 }),
      transport.send,
    );
    const error = await rejection(adapter.complete(request({ timeoutMs: 50 })));

    expect(error.failure.class).toBe('timeout');
    expect(transport.requests).toHaveLength(1);
  });

  it('answers with a timeout when the budget is gone after the last attempt', async () => {
    const transport: ProviderTransport = async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 60));
      return { status: 503, headers: {}, body: '' };
    };

    const adapter = new ProviderAdapter(
      settings({ maxRetries: 0, attemptTimeoutMs: 30, totalTimeoutMs: 30 }),
      transport,
    );
    const error = await rejection(adapter.complete(request({ timeoutMs: 30 })));

    expect(error.failure.class).toBe('timeout');
  });

  it('reports a missing endpoint as an unavailability', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ baseUrl: undefined }), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
  });

  it('turns an answer that is not a classification into no failure at all', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('not a classification at all'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.text).toBe('not a classification at all');
  });
});

describe('the answer the adapter returns', () => {
  it('carries the answer, the finish reason, the correlation identifier and the usage', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.text).toBe('the answer');
    expect(result.finishReason).toBe('stop');
    expect(result.requestId).toBe('chatcmpl-1');
    expect(result.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
  });

  it('takes the correlation identifier from the response header', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer', null), { 'x-request-id': 'header-1' });

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.requestId).toBe('header-1');
  });

  it('falls back to the identifier in the body when the header is absent', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer', 'body-1'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.requestId).toBe('body-1');
  });

  it('prefers the correlation identifier in the header over the one in the body', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer', 'body-1'), { 'x-request-id': 'header-1' });

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect(result.requestId).toBe('header-1');
  });

  it('carries no correlation identifier when the provider sent none', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer', null));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect('requestId' in result).toBe(false);
  });

  it('leaves every optional member out rather than reporting a zero for it', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, JSON.stringify({ choices: [{ message: { content: 'the answer' } }] }));

    const adapter = new ProviderAdapter(settings(), transport.send);
    const result = await adapter.complete(request());

    expect('finishReason' in result).toBe(false);
    expect('requestId' in result).toBe(false);
    expect('inputTokens' in result.usage).toBe(false);
    expect('outputTokens' in result.usage).toBe(false);
  });
});

describe('the delay before a retry', () => {
  it('doubles the delay for each attempt and caps it', () => {
    expect(retryDelayBaseMs(0)).toBe(250);
    expect(retryDelayBaseMs(1)).toBe(500);
    expect(retryDelayBaseMs(2)).toBe(1000);
    expect(retryDelayBaseMs(4)).toBe(4000);
    expect(retryDelayBaseMs(9)).toBe(4000);
  });

  it('multiplies the delay by a factor between one half and one', () => {
    for (const attempt of [0, 1, 2, 9]) {
      const base = retryDelayBaseMs(attempt);
      const delay = computeRetryDelayMs(attempt);

      expect(delay).toBeGreaterThanOrEqual(base * 0.5);
      expect(delay).toBeLessThanOrEqual(base);
    }
  });

  it('uses the larger of the jittered delay and the wait the provider asked for', () => {
    expect(computeRetryDelayMs(0, 5_000)).toBe(5_000);
    expect(computeRetryDelayMs(0, 10)).toBeGreaterThanOrEqual(125);
  });
});

describe('the ceiling the adapter applies to an attempt', () => {
  it('uses the caller ceiling when it is the smallest of the three', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ attemptTimeoutMs: 30_000 }), transport.send);
    await adapter.complete(request({ timeoutMs: 2_000 }));

    expect(transport.lastRequest().timeoutMs).toBe(2_000);
  });

  it('uses the configured attempt ceiling when it is the smallest of the three', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ attemptTimeoutMs: 1_500 }), transport.send);
    await adapter.complete(request({ timeoutMs: 30_000 }));

    expect(transport.lastRequest().timeoutMs).toBe(1_500);
  });

  it('uses what is left of the budget when it is the smallest of the three', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ attemptTimeoutMs: 30_000, totalTimeoutMs: 100 }), transport.send);
    await adapter.complete(request({ timeoutMs: 30_000 }));

    expect(transport.lastRequest().timeoutMs).toBeGreaterThan(0);
    expect(transport.lastRequest().timeoutMs).toBeLessThanOrEqual(100);
  });

  it('sends no request at all when the budget is gone', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings({ totalTimeoutMs: 0 }), transport.send);
    const error = await rejection(adapter.complete(request()));

    expect(error.failure.class).toBe('timeout');
    expect(transport.requests).toHaveLength(0);
  });
});

describe('the credential the adapter holds', () => {
  it('sends the credential in the authorization header and nowhere else', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const adapter = new ProviderAdapter(settings(), transport.send);
    await adapter.complete(request());

    const sent = transport.lastRequest();

    expect(sent.headers['authorization']).toBe(`Bearer ${CREDENTIAL}`);
    expect(JSON.stringify(sent).split(CREDENTIAL).length - 1).toBe(1);
  });

  it('keeps the credential out of the failure, the message and the record of what was written', async () => {
    const transport = new ScriptedTransport();
    transport.answer(401, '');

    const adapter = new ProviderAdapter(settings(), transport.send);
    const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const errors = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      const error = await rejection(adapter.complete(request()));

      expect(error.message).not.toContain(CREDENTIAL);
      expect(JSON.stringify(error.failure)).not.toContain(CREDENTIAL);
      expect(Object.keys(error.failure).sort()).toEqual(['class', 'retryable']);
      expect(output).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
    } finally {
      output.mockRestore();
      errors.mockRestore();
    }
  });
});
