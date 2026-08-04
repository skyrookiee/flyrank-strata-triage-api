import {
  ConfigurationError,
  formatConfigurationFailures,
  loadConfiguration,
  parseConfiguration,
} from '../../src/capabilities/service-runtime/configuration/configuration';
import type { ConfigurationFailure } from '../../src/capabilities/service-runtime/configuration/configuration';
import { CONFIGURATION_VARIABLE_NAMES } from '../../src/capabilities/service-runtime/configuration/configuration-defaults';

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

function failuresOf(source: NodeJS.ProcessEnv): readonly ConfigurationFailure[] {
  try {
    parseConfiguration(source);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error.failures;
    }
    throw error;
  }
  throw new Error('the configuration was accepted but a rejection was expected');
}

function failuresOrNone(source: NodeJS.ProcessEnv): readonly ConfigurationFailure[] {
  try {
    parseConfiguration(source);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error.failures;
    }
    throw error;
  }
  return [];
}

describe('configuration parsing', () => {
  it('applies every documented default to the variables that have one', () => {
    const configuration = parseConfiguration(environment());

    expect(configuration.process).toEqual({
      nodeEnv: 'production',
      port: 3000,
      logLevel: 'info',
      shutdownGraceSeconds: 10,
    });
    expect(configuration.database).toEqual({
      host: '127.0.0.1',
      port: 5432,
      name: 'strata',
      user: 'strata',
      password: DATABASE_PASSWORD,
    });
    expect(configuration.authentication.jwtExpiresInSeconds).toBe(900);
    expect(configuration.authentication.refreshTokenExpiresInSeconds).toBe(604_800);
    expect(configuration.aiCapability).toEqual({
      enabled: true,
      maxOutputTokens: 4000,
      maxInputTokens: 8000,
      attemptTimeoutMs: 10_000,
      totalTimeoutMs: 20_000,
      maxRetries: 2,
      maxConcurrency: 4,
      rateLimitPerMinute: 20,
      temperature: 0.2,
      maxCallsPerRequest: 4,
      quarantinePath: 'logs/quarantine.jsonl',
      quarantineMode: 'hash',
      stubModelName: 'stub',
    });
    expect(configuration.transport).toEqual({ maxRequestBodyBytes: 65_536, corsAllowedOrigins: [] });
  });

  it('makes the metrics public by default and private when asked', () => {
    expect(parseConfiguration(environment()).observability?.metricsPublic).toBe(true);
    expect(parseConfiguration(environment({ METRICS_PUBLIC: 'false' })).observability?.metricsPublic).toBe(false);
  });

  it('carries the provider values the environment gave rather than a default for them', () => {
    const configuration = parseConfiguration(environment());

    expect(configuration.aiProvider.baseUrl).toBe(PROVIDER_ENDPOINT);
    expect(configuration.aiProvider.model).toBe(PROVIDER_MODEL);
  });

  it('carries every value exactly as it was given', () => {
    const configuration = parseConfiguration(
      environment({
        NODE_ENV: 'test',
        APP_PORT: '8080',
        LOG_LEVEL: 'debug',
        SHUTDOWN_GRACE_SECONDS: '30',
        DATABASE_HOST: 'db.internal',
        DATABASE_PORT: '6543',
        DATABASE_NAME: 'strata_prod',
        DATABASE_USER: 'app',
        TEST_DATABASE_NAME: 'strata_test_2',
        JWT_EXPIRES_IN_SECONDS: '60',
        OPENAI_BASE_URL: 'https://provider.example/v1',
        OPENAI_API_KEY: 'a-provider-credential',
        OPENAI_MODEL: 'a-model',
        OPENAI_REASONING_EFFORT: 'high',
        AI_ENABLED: 'true',
        AI_MAX_OUTPUT_TOKENS: '100',
        AI_ATTEMPT_TIMEOUT_MS: '1000',
        AI_TOTAL_TIMEOUT_MS: '2000',
        AI_MAX_RETRIES: '0',
        AI_MAX_CONCURRENCY: '1',
        AI_RATE_LIMIT_PER_MINUTE: '5',
        MAX_REQUEST_BODY_BYTES: '2048',
        CORS_ALLOWED_ORIGINS: 'https://one.example, https://two.example',
      }),
    );

    expect(configuration.process.nodeEnv).toBe('test');
    expect(configuration.process.port).toBe(8080);
    expect(configuration.process.logLevel).toBe('debug');
    expect(configuration.process.shutdownGraceSeconds).toBe(30);
    expect(configuration.database.host).toBe('db.internal');
    expect(configuration.database.port).toBe(6543);
    expect(configuration.database.name).toBe('strata_prod');
    expect(configuration.database.user).toBe('app');
    expect(configuration.authentication.jwtExpiresInSeconds).toBe(60);
    expect(configuration.aiProvider.baseUrl).toBe('https://provider.example/v1');
    expect(configuration.aiProvider.model).toBe('a-model');
    expect(configuration.aiProvider.reasoningEffort).toBe('high');
    expect(configuration.aiCapability.enabled).toBe(true);
    expect(configuration.aiCapability.maxOutputTokens).toBe(100);
    expect(configuration.aiCapability.attemptTimeoutMs).toBe(1000);
    expect(configuration.aiCapability.totalTimeoutMs).toBe(2000);
    expect(configuration.aiCapability.maxRetries).toBe(0);
    expect(configuration.aiCapability.maxConcurrency).toBe(1);
    expect(configuration.aiCapability.rateLimitPerMinute).toBe(5);
    expect(configuration.transport.maxRequestBodyBytes).toBe(2048);
    expect(configuration.transport.corsAllowedOrigins).toEqual(['https://one.example', 'https://two.example']);
  });

  it("refuses every variable the schema may not be missing, by name and in the schema's words", () => {
    const missing = CONFIGURATION_VARIABLE_NAMES.filter((name) =>
      failuresOrNone(environment({ AI_ENABLED: 'false', [name]: undefined })).some(
        (failure) => failure.variable === name,
      ),
    );

    expect(missing).toEqual(['DATABASE_PASSWORD', 'JWT_SECRET']);

    for (const name of missing) {
      const failure = failuresOrNone(environment({ AI_ENABLED: 'false', [name]: undefined })).find(
        (candidate) => candidate.variable === name,
      );

      expect({ name, reason: failure?.reason }).toEqual({ name, reason: 'is required' });
    }
  });

  it('carries no credential when the environment gives a blank one', () => {
    const configuration = parseConfiguration(environment({ OPENAI_API_KEY: '', AI_ENABLED: 'false' }));

    expect(configuration.aiProvider.apiKey).toBeUndefined();
  });

  it('rejects a malformed port by name', () => {
    const failures = failuresOf(environment({ APP_PORT: 'not-a-port' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['APP_PORT']);
  });

  it('rejects a malformed log level by name', () => {
    const failures = failuresOf(environment({ LOG_LEVEL: 'chatty' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['LOG_LEVEL']);
  });

  it('rejects a missing signing secret by name and prints no value for it', () => {
    const failures = failuresOf({ DATABASE_PASSWORD });

    expect(failures.map((failure) => failure.variable)).toEqual(['JWT_SECRET']);
    expect(failures[0]?.reason).toContain('required');
    expect(failures[0]?.received).toBeUndefined();
  });

  it('rejects a signing secret shorter than the minimum length by name', () => {
    const failures = failuresOf(environment({ JWT_SECRET: 'a'.repeat(31) }));

    expect(failures.map((failure) => failure.variable)).toEqual(['JWT_SECRET']);
    expect(failures[0]?.reason).toContain('32');
  });

  it('rejects a missing provider credential while the capability is enabled', () => {
    const failures = failuresOf(environment({ OPENAI_API_KEY: undefined }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_API_KEY']);
  });

  it('rejects a missing provider endpoint while the capability is enabled', () => {
    const failures = failuresOf(environment({ OPENAI_BASE_URL: undefined }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_BASE_URL']);
  });

  it('rejects a malformed provider endpoint while the capability is enabled', () => {
    const failures = failuresOf(environment({ OPENAI_BASE_URL: 'not-an-endpoint' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_BASE_URL']);
  });

  it('rejects a missing provider model while the capability is enabled', () => {
    const failures = failuresOf(environment({ OPENAI_MODEL: undefined }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_MODEL']);
  });

  it('rejects a blank provider model while the capability is enabled', () => {
    const failures = failuresOf(environment({ OPENAI_MODEL: '   ' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_MODEL']);
  });

  it('names every missing provider variable in one report', () => {
    const failures = failuresOf(
      environment({ OPENAI_BASE_URL: undefined, OPENAI_API_KEY: undefined, OPENAI_MODEL: undefined }),
    );

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_BASE_URL', 'OPENAI_MODEL', 'OPENAI_API_KEY']);
  });

  it('accepts a missing provider credential while the capability is switched off', () => {
    const configuration = parseConfiguration({
      JWT_SECRET: SIGNING_SECRET,
      DATABASE_PASSWORD,
      AI_ENABLED: 'false',
    });

    expect(configuration.aiCapability.enabled).toBe(false);
    expect(configuration.aiProvider.apiKey).toBeUndefined();
  });

  it('accepts a missing provider endpoint and model while the capability is switched off', () => {
    const configuration = parseConfiguration({
      JWT_SECRET: SIGNING_SECRET,
      DATABASE_PASSWORD,
      AI_ENABLED: 'false',
    });

    expect(configuration.aiProvider.baseUrl).toBeUndefined();
    expect(configuration.aiProvider.model).toBeUndefined();
  });

  it('accepts a missing provider credential while the local provider is selected', () => {
    const configuration = parseConfiguration({
      JWT_SECRET: SIGNING_SECRET,
      DATABASE_PASSWORD,
      AI_PROVIDER: 'stub',
    });

    expect(configuration.aiProvider.mode).toBe('stub');
    expect(configuration.aiProvider.apiKey).toBeUndefined();
  });

  it('selects the remote provider when the variable is absent', () => {
    const configuration = parseConfiguration(environment());

    expect(configuration.aiProvider.mode).toBe('remote');
  });

  it('rejects a provider the port does not have, by name', () => {
    const failures = failuresOf(environment({ AI_PROVIDER: 'another' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['AI_PROVIDER']);
  });

  it('rejects a total classification budget below the per-attempt timeout and names both variables', () => {
    const failures = failuresOf(environment({ AI_ATTEMPT_TIMEOUT_MS: '30000', AI_TOTAL_TIMEOUT_MS: '10000' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['AI_TOTAL_TIMEOUT_MS', 'AI_ATTEMPT_TIMEOUT_MS']);
  });

  it('rejects a timeout that is not a positive integer by name', () => {
    const failures = failuresOf(environment({ AI_ATTEMPT_TIMEOUT_MS: '-1' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['AI_ATTEMPT_TIMEOUT_MS']);
  });

  it('rejects a reasoning effort outside the set the provider accepts', () => {
    const failures = failuresOf(environment({ OPENAI_REASONING_EFFORT: 'extreme' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['OPENAI_REASONING_EFFORT']);
  });

  it('carries no reasoning effort when the variable is absent', () => {
    const configuration = parseConfiguration(environment());

    expect(configuration.aiProvider.reasoningEffort).toBeUndefined();
  });

  it('treats an empty origin list as no allowed origin', () => {
    const configuration = parseConfiguration(environment({ CORS_ALLOWED_ORIGINS: '' }));

    expect(configuration.transport.corsAllowedOrigins).toEqual([]);
  });

  it('trims the whitespace around every origin in the list', () => {
    const configuration = parseConfiguration(
      environment({ CORS_ALLOWED_ORIGINS: ' https://one.example , https://two.example ' }),
    );

    expect(configuration.transport.corsAllowedOrigins).toEqual(['https://one.example', 'https://two.example']);
  });

  it('rejects an origin that is not a valid origin', () => {
    const failures = failuresOf(environment({ CORS_ALLOWED_ORIGINS: 'not-an-origin' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['CORS_ALLOWED_ORIGINS']);
  });

  it('treats a present but empty value as absent for a variable that has a default', () => {
    const configuration = parseConfiguration(environment({ APP_PORT: '', LOG_LEVEL: '' }));

    expect(configuration.process.port).toBe(3000);
    expect(configuration.process.logLevel).toBe('info');
  });

  it('rejects a present but empty value for a variable that may not be empty', () => {
    const failures = failuresOf(environment({ DATABASE_PASSWORD: '' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['DATABASE_PASSWORD']);
  });

  it('reads the kill switch as a strict boolean', () => {
    expect(parseConfiguration(environment({ AI_ENABLED: 'true' })).aiCapability.enabled).toBe(true);
    expect(parseConfiguration(environment({ AI_ENABLED: 'false' })).aiCapability.enabled).toBe(false);
  });

  it('refuses a kill switch that is not spelled true or false', () => {
    for (const value of ['yes', 'no', 'on', 'off', '1', '0', 'maybe']) {
      const failures = failuresOf(environment({ AI_ENABLED: value }));

      expect(failures.map((failure) => failure.variable)).toEqual(['AI_ENABLED']);
    }
  });

  it('rejects a value that is neither a recognised truthy nor a recognised falsey token', () => {
    const failures = failuresOf(environment({ LIVE_PROVIDER_TESTS: 'maybe' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['LIVE_PROVIDER_TESTS']);
  });

  it('names every offending variable in one report rather than stopping at the first', () => {
    const failures = failuresOf(environment({ APP_PORT: 'not-a-port', LOG_LEVEL: 'chatty', JWT_SECRET: 'short' }));

    expect(failures.map((failure) => failure.variable).sort()).toEqual(['APP_PORT', 'JWT_SECRET', 'LOG_LEVEL']);
  });

  it('writes one line per offending variable and never a secret value', () => {
    const rejectedSecret = 'a'.repeat(20);
    const failures = failuresOf(environment({ APP_PORT: 'not-a-port', JWT_SECRET: rejectedSecret }));

    const report = formatConfigurationFailures(failures);

    expect(report.split('\n')).toHaveLength(2);
    expect(report).toContain('APP_PORT');
    expect(report).toContain('not-a-port');
    expect(report).not.toContain(rejectedSecret);
  });
});

describe('the parsed configuration object', () => {
  it('is frozen, so a consumer cannot change it', () => {
    const configuration = parseConfiguration(environment());

    expect(Object.isFrozen(configuration)).toBe(true);
    expect(Object.isFrozen(configuration.process)).toBe(true);
    expect(Object.isFrozen(configuration.database)).toBe(true);
  });

  it('is produced by a single read of the environment', () => {
    process.env['JWT_SECRET'] = SIGNING_SECRET;
    process.env['DATABASE_PASSWORD'] = DATABASE_PASSWORD;
    process.env['AI_ENABLED'] = 'false';

    try {
      const first = loadConfiguration();
      const second = loadConfiguration();

      expect(first).toBe(second);
    } finally {
      delete process.env['JWT_SECRET'];
      delete process.env['DATABASE_PASSWORD'];
      delete process.env['AI_ENABLED'];
    }
  });
});
