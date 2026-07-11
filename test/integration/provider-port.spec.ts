import { Test } from '@nestjs/testing';
import { AiTriageModule } from '../../src/capabilities/ai-triage/ai-triage.module';
import { ProviderFailureError } from '../../src/capabilities/ai-triage/provider/provider-failure.error';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort, ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';
import { ProviderTestingModule } from '../support/provider-testing.module';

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

describe('the provider port', () => {
  it('loads the triage module, which depends on nothing outside its own area', async () => {
    const module = await Test.createTestingModule({ imports: [AiTriageModule] }).compile();

    expect(module).toBeDefined();
  });

  it('resolves the deterministic double through the token', async () => {
    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();

    const provider = module.get<ProviderPort>(PROVIDER_PORT);

    expect(provider).toBeInstanceOf(DeterministicProviderDouble);
  });

  it('resolves the same double through the token and through its own class', async () => {
    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();

    const provider = module.get<ProviderPort>(PROVIDER_PORT);
    const double = module.get(DeterministicProviderDouble);

    expect(provider).toBe(double);
  });

  it('can be scripted and called through the port', async () => {
    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();
    const provider = module.get<ProviderPort>(PROVIDER_PORT);
    const double = module.get(DeterministicProviderDouble);

    double.scriptResult({
      text: '{"category":"engineering","priority":"medium","confidence":0.9,"reason":"because","suggestedLabels":[]}',
      finishReason: 'stop',
      requestId: 'provider-request-3',
      usage: { inputTokens: 42, outputTokens: 21 },
    });

    const result = await provider.complete(aRequest());

    expect(result.text).toContain('"category":"engineering"');
    expect(result.finishReason).toBe('stop');
    expect(result.usage).toEqual({ inputTokens: 42, outputTokens: 21 });
    expect(double.requests()).toHaveLength(1);
  });

  it('carries each of the four failure classes through the port', async () => {
    const module = await Test.createTestingModule({ imports: [ProviderTestingModule] }).compile();
    const provider = module.get<ProviderPort>(PROVIDER_PORT);
    const double = module.get(DeterministicProviderDouble);

    double.scriptRejectedCredential();
    double.scriptThrottle(1200);
    double.scriptUnavailable();
    double.scriptTimeout();

    const classes: string[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const rejection = await provider.complete(aRequest()).catch((error: unknown) => error);
      expect(rejection).toBeInstanceOf(ProviderFailureError);
      classes.push((rejection as ProviderFailureError).failure.class);
    }

    expect(classes).toEqual(['credential_rejected', 'throttled', 'unavailable', 'timeout']);
  });
});
