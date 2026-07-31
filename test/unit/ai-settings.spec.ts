import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';

const SIGNING_SECRET = 'a-signing-secret-that-is-long-enough';
const DATABASE_PASSWORD = 'a-database-password';
const PROVIDER_CREDENTIAL = 'a-provider-credential';
const PROVIDER_ENDPOINT = 'https://provider.example/v1';
const PROVIDER_MODEL = 'a-provider-model';

function environment(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    JWT_SECRET: SIGNING_SECRET,
    DATABASE_PASSWORD,
    OPENAI_BASE_URL: PROVIDER_ENDPOINT,
    OPENAI_API_KEY: PROVIDER_CREDENTIAL,
    OPENAI_MODEL: PROVIDER_MODEL,
    ...overrides,
  };
}

describe('the settings of the AI capability', () => {
  it('exposes the configured values of the capability', () => {
    const settings = toAiSettings(
      parseConfiguration(
        environment({
          AI_ENABLED: 'true',
          AI_MAX_OUTPUT_TOKENS: '500',
          AI_MAX_INPUT_TOKENS: '600',
          AI_ATTEMPT_TIMEOUT_MS: '1500',
          AI_TOTAL_TIMEOUT_MS: '4000',
          AI_MAX_RETRIES: '3',
          AI_MAX_CONCURRENCY: '7',
          AI_RATE_LIMIT_PER_MINUTE: '45',
        }),
      ),
    );

    expect(settings).toEqual({
      enabled: true,
      mode: 'remote',
      baseUrl: PROVIDER_ENDPOINT,
      apiKey: PROVIDER_CREDENTIAL,
      model: PROVIDER_MODEL,
      reasoningEffort: undefined,
      attemptTimeoutMs: 1500,
      totalTimeoutMs: 4000,
      maxOutputTokens: 500,
      maxInputTokens: 600,
      maxRetries: 3,
      maxConcurrency: 7,
      rateLimitPerMinute: 45,
      temperature: 0.2,
      maxCallsPerRequest: 4,
      quarantinePath: 'logs/quarantine.jsonl',
      quarantineMode: 'hash',
      stubModelName: 'stub',
    });
  });

  it('takes the documented defaults for the variables that were not set', () => {
    const settings = toAiSettings(parseConfiguration(environment()));

    expect(settings.maxOutputTokens).toBe(4000);
    expect(settings.attemptTimeoutMs).toBe(10_000);
    expect(settings.totalTimeoutMs).toBe(20_000);
    expect(settings.maxRetries).toBe(2);
    expect(settings.maxConcurrency).toBe(4);
    expect(settings.rateLimitPerMinute).toBe(20);
  });

  it('leaves the reasoning effort absent rather than defaulting it', () => {
    const settings = toAiSettings(parseConfiguration(environment()));

    expect(settings.reasoningEffort).toBeUndefined();
  });

  it('carries the reasoning effort when it is configured', () => {
    const settings = toAiSettings(parseConfiguration(environment({ OPENAI_REASONING_EFFORT: 'high' })));

    expect(settings.reasoningEffort).toBe('high');
  });

  it('reports the capability as switched off when the switch is off', () => {
    const settings = toAiSettings(parseConfiguration(environment({ AI_ENABLED: 'false' })));

    expect(settings.enabled).toBe(false);
  });

  it('carries the selected provider', () => {
    const settings = toAiSettings(parseConfiguration(environment({ AI_PROVIDER: 'stub' })));

    expect(settings.mode).toBe('stub');
  });
});
