import { ProviderFailureError } from '../../src/capabilities/ai-triage/provider/provider-failure.error';
import type { ProviderFailureClass, ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicProviderDouble, UnstubbedProviderError } from '../support/deterministic-provider-double';

function aRequest(overrides: Partial<ProviderRequest> = {}): ProviderRequest {
  return {
    kind: 'classification',
    systemPrompt: 'the instructions',
    userPrompt: 'the task text',
    model: 'strata-model',
    reasoningEffort: 'medium',
    maxOutputTokens: 512,
    timeoutMs: 30_000,
    ...overrides,
  };
}

describe('the deterministic provider double', () => {
  let provider: DeterministicProviderDouble;

  beforeEach(() => {
    provider = new DeterministicProviderDouble();
  });

  it('resolves with the scripted result and records the request that was made', async () => {
    const result = {
      text: '{"category":"engineering"}',
      finishReason: 'stop',
      requestId: 'provider-request-1',
      usage: { inputTokens: 120, outputTokens: 34 },
    };
    provider.scriptResult(result);

    const request = aRequest();
    await expect(provider.complete(request)).resolves.toEqual(result);
    expect(provider.requests()).toEqual([request]);
  });

  it('carries the answer, the finish reason, the request identifier and the usage, and nothing else', async () => {
    provider.scriptResult({
      text: 'the answer',
      finishReason: 'stop',
      requestId: 'provider-request-2',
      usage: { inputTokens: 10, outputTokens: 5 },
    });

    const result = await provider.complete(aRequest());

    expect(Object.keys(result).sort()).toEqual(['finishReason', 'requestId', 'text', 'usage']);
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });

  it('records the model, the reasoning effort, the output budget and the timeout unchanged', async () => {
    provider.scriptResult({ text: 'the answer', usage: {} });
    const request = aRequest({ model: 'a-model', reasoningEffort: 'high', maxOutputTokens: 256, timeoutMs: 1234 });

    await provider.complete(request);

    const [recorded] = provider.requests();
    expect(recorded?.model).toBe('a-model');
    expect(recorded?.reasoningEffort).toBe('high');
    expect(recorded?.maxOutputTokens).toBe(256);
    expect(recorded?.timeoutMs).toBe(1234);
  });

  it('holds no credential, no base URL and no member beyond the seven the request defines', async () => {
    provider.scriptResult({ text: 'the answer', usage: {} });

    await provider.complete(aRequest());

    const [recorded] = provider.requests();
    expect(Object.keys(recorded ?? {}).sort()).toEqual([
      'kind',
      'maxOutputTokens',
      'model',
      'reasoningEffort',
      'systemPrompt',
      'timeoutMs',
      'userPrompt',
    ]);
  });

  it('resolves with a malformed answer rather than throwing when the output is invalid', async () => {
    provider.scriptInvalidOutput('this is not json');

    await expect(provider.complete(aRequest())).resolves.toEqual({
      text: 'this is not json',
      usage: {},
    });
  });

  it('rejects with a retryable timeout when a timeout is scripted', async () => {
    provider.scriptTimeout();

    const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(ProviderFailureError);
    expect((rejection as ProviderFailureError).failure).toEqual({ class: 'timeout', retryable: true });
  });

  it('rejects with a throttle carrying the scripted retry delay', async () => {
    provider.scriptThrottle(2500);

    const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);

    expect((rejection as ProviderFailureError).failure).toEqual({
      class: 'throttled',
      retryable: true,
      retryAfterMs: 2500,
    });
  });

  it('rejects with a throttle carrying a one second delay when none is scripted', async () => {
    provider.scriptThrottle();

    const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);

    expect((rejection as ProviderFailureError).failure.retryAfterMs).toBe(1000);
  });

  it('rejects with a credential rejection that is not retryable', async () => {
    provider.scriptRejectedCredential();

    const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);

    expect((rejection as ProviderFailureError).failure).toEqual({
      class: 'credential_rejected',
      retryable: false,
    });
  });

  it('rejects with a retryable unavailability', async () => {
    provider.scriptUnavailable();

    const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);

    expect((rejection as ProviderFailureError).failure).toEqual({ class: 'unavailable', retryable: true });
  });

  it('makes the four failure classes distinguishable by type rather than by message', async () => {
    const classes: ProviderFailureClass[] = [];

    provider.scriptRejectedCredential();
    provider.scriptThrottle(500);
    provider.scriptUnavailable();
    provider.scriptTimeout();

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);
      classes.push((rejection as ProviderFailureError).failure.class);
    }

    expect(new Set(classes).size).toBe(4);
    expect(classes).toEqual(['credential_rejected', 'throttled', 'unavailable', 'timeout']);
  });

  it('rejects with the unstubbed-provider error when the queue is empty', async () => {
    const rejection = await provider
      .complete(aRequest({ model: 'the-unstubbed-model' }))
      .catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(UnstubbedProviderError);
    expect((rejection as Error).message).toContain('the-unstubbed-model');
  });

  it('consumes one script at a time', async () => {
    provider.scriptResult({ text: 'first', usage: {} });

    await expect(provider.complete(aRequest())).resolves.toMatchObject({ text: 'first' });
    await expect(provider.complete(aRequest())).rejects.toBeInstanceOf(UnstubbedProviderError);
  });

  it('answers the scripts in the order they were given', async () => {
    provider.scriptResult({ text: 'first', usage: {} });
    provider.scriptResult({ text: 'second', usage: {} });

    await expect(provider.complete(aRequest())).resolves.toMatchObject({ text: 'first' });
    await expect(provider.complete(aRequest())).resolves.toMatchObject({ text: 'second' });
  });

  it('empties the queue and the recorded requests when it is reset', async () => {
    provider.scriptResult({ text: 'the answer', usage: {} });
    await provider.complete(aRequest());

    provider.reset();

    expect(provider.requests()).toEqual([]);
    await expect(provider.complete(aRequest())).rejects.toBeInstanceOf(UnstubbedProviderError);
  });

  it('rejects a timeout with a delay only after that delay has passed', async () => {
    provider.scriptTimeout(120);

    const startedAt = Date.now();
    await expect(provider.complete(aRequest())).rejects.toBeInstanceOf(ProviderFailureError);

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(100);
  });
});
