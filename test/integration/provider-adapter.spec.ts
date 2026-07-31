import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { AiTriageModule } from '../../src/capabilities/ai-triage/ai-triage.module';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { ProviderFailureError } from '../../src/capabilities/ai-triage/provider/provider-failure.error';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort, ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import {
  defaultProviderTransport,
  ProviderRequestTimeoutError,
} from '../../src/capabilities/ai-triage/provider/provider-transport';
import type {
  ProviderTransport,
  ProviderTransportRequest,
  ProviderTransportResponse,
} from '../../src/capabilities/ai-triage/provider/provider-transport';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { createApplication } from '../support/application';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';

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

function answerBody(content: string): string {
  return JSON.stringify({
    id: 'chatcmpl-1',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 11, completion_tokens: 7 },
  });
}

function request(): ProviderRequest {
  return {
    kind: 'classification',
    systemPrompt: 'the system instructions',
    userPrompt: 'the task text',
    model: 'a-model',
    reasoningEffort: '',
    maxOutputTokens: 4000,
    timeoutMs: 5_000,
  };
}

async function bindProvider(transport: ProviderTransport): Promise<ProviderPort> {
  const module = await Test.createTestingModule({
    providers: [
      {
        provide: PROVIDER_PORT,
        useFactory: () => new ProviderAdapter(toAiSettings(loadConfiguration()), transport),
        inject: [],
      },
    ],
  }).compile();

  return module.get<ProviderPort>(PROVIDER_PORT);
}

async function rejection(promise: Promise<unknown>): Promise<ProviderFailureError> {
  try {
    await promise;
  } catch (error) {
    return error as ProviderFailureError;
  }

  throw new Error('the call resolved but a failure was expected');
}

interface ProviderStub {
  url: string;
  requests: { method: string | undefined; headers: IncomingHttpHeaders; body: string }[];
  openRequests(): number;
  close(): Promise<void>;
}

async function startProviderStub(answer: boolean): Promise<ProviderStub> {
  const requests: ProviderStub['requests'] = [];
  let open = 0;
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];

    open += 1;
    response.on('close', () => {
      open -= 1;
    });

    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      requests.push({
        method: request.method,
        headers: request.headers,
        body: Buffer.concat(chunks).toString(),
      });

      if (!answer) {
        return;
      }

      response.writeHead(200, { 'content-type': 'application/json', 'x-request-id': 'local-1' });
      response.end(JSON.stringify({ id: 'local-1', choices: [{ message: { content: 'the answer' } }] }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    openRequests: () => open,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function waitUntil(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (condition()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('the provider adapter bound against a stubbed transport', () => {
  it('gives the transport the request the port asked for and resolves with the port vocabulary', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]?.body).toEqual({
      model: 'a-model',
      messages: [
        { role: 'system', content: 'the system instructions' },
        { role: 'user', content: 'the task text' },
      ],
      max_tokens: 4000,
      temperature: 0.2,
    });
    expect(result.text).toBe('the answer');
    expect(result.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
  });

  it('rejects with the port vocabulary when the provider refuses the credential', async () => {
    const transport = new ScriptedTransport();
    transport.answer(401, '');

    const provider = await bindProvider(transport.send);
    const error = await rejection(provider.complete(request()));

    expect(error).toBeInstanceOf(ProviderFailureError);
    expect(error.failure.class).toBe('credential_rejected');
    expect(error.failure.retryable).toBe(false);
    expect(transport.requests).toHaveLength(1);
  });

  it('reports a throttled provider and retries it', async () => {
    const transport = new ScriptedTransport();
    transport.answer(429, '', { 'retry-after': '0' });
    transport.answer(429, '', { 'retry-after': '0' });
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(transport.requests).toHaveLength(3);
    expect(result.text).toBe('the answer');
  });

  it('reports an unavailable provider and retries it', async () => {
    const transport = new ScriptedTransport();
    transport.answer(503, '');
    transport.answer(503, '');
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(transport.requests).toHaveLength(3);
    expect(result.text).toBe('the answer');
  });

  it('reports a request that ran out of time and retries it', async () => {
    const transport = new ScriptedTransport();
    transport.refuse(new ProviderRequestTimeoutError());
    transport.refuse(new ProviderRequestTimeoutError());
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(transport.requests).toHaveLength(3);
    expect(result.text).toBe('the answer');
  });

  it('reports a refused connection as unavailable and retries it', async () => {
    const transport = new ScriptedTransport();
    transport.refuse(new Error('the connection was refused'));
    transport.refuse(new Error('the connection was refused'));
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(transport.requests).toHaveLength(3);
    expect(result.text).toBe('the answer');
  });

  it('does not retry a failure that is not retryable', async () => {
    const transport = new ScriptedTransport();
    transport.answer(400, '');

    const provider = await bindProvider(transport.send);
    const error = await rejection(provider.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
    expect(transport.requests).toHaveLength(1);
  });

  it('reports an answer with no answer body without retrying it', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, JSON.stringify({ choices: [] }));

    const provider = await bindProvider(transport.send);
    const error = await rejection(provider.complete(request()));

    expect(error.failure.class).toBe('unavailable');
    expect(error.failure.retryable).toBe(false);
    expect(transport.requests).toHaveLength(1);
  });

  it('carries the correlation identifier the provider reported in the header', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'), { 'x-request-id': 'header-1' });

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(result.requestId).toBe('header-1');
  });

  it('carries no token counts when the provider reported no usage', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, JSON.stringify({ choices: [{ message: { content: 'the answer' } }] }));

    const provider = await bindProvider(transport.send);
    const result = await provider.complete(request());

    expect(result.usage).toEqual({});
  });

  it('sends the reasoning split when the reasoning effort is configured', async () => {
    const transport = new ScriptedTransport();
    transport.answer(200, answerBody('the answer'));

    const provider = await bindProvider(transport.send);
    await provider.complete({ ...request(), reasoningEffort: 'high' });

    expect(transport.requests[0]?.body['reasoning_effort']).toBe('high');
  });
});

describe('the default transport', () => {
  it('sends the request to the endpoint and returns what came back', async () => {
    const stub = await startProviderStub(true);

    try {
      const response = await defaultProviderTransport({
        url: `${stub.url}/chat/completions`,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${CREDENTIAL}` },
        body: { model: 'a-model', messages: [{ role: 'user', content: 'the task text' }] },
        timeoutMs: 5_000,
      });

      expect(response.status).toBe(200);
      expect(response.headers['x-request-id']).toBe('local-1');
      expect(JSON.parse(response.body)).toEqual({
        id: 'local-1',
        choices: [{ message: { content: 'the answer' } }],
      });
      expect(stub.requests[0]?.method).toBe('POST');
      expect(stub.requests[0]?.headers['authorization']).toBe(`Bearer ${CREDENTIAL}`);
      expect(JSON.parse(stub.requests[0]?.body ?? '{}')).toEqual({
        model: 'a-model',
        messages: [{ role: 'user', content: 'the task text' }],
      });
    } finally {
      await stub.close();
    }
  });

  it('gives up inside the ceiling and leaves no request outstanding', async () => {
    const stub = await startProviderStub(false);

    try {
      await expect(
        defaultProviderTransport({
          url: `${stub.url}/chat/completions`,
          headers: { 'content-type': 'application/json' },
          body: { model: 'a-model' },
          timeoutMs: 100,
        }),
      ).rejects.toThrow('the provider request did not answer inside its ceiling');

      await waitUntil(() => stub.openRequests() === 0);

      expect(stub.openRequests()).toBe(0);
    } finally {
      await stub.close();
    }
  });
});

describe('the provider binding in the running service', () => {
  it('is the deterministic double rather than the adapter', async () => {
    const app = await createApplication();

    try {
      const bound = app.select(AiTriageModule).get(PROVIDER_PORT, { strict: true });

      expect(bound).toBeInstanceOf(DeterministicProviderDouble);
    } finally {
      await app.close();
    }
  });
});
