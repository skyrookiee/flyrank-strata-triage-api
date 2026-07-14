import { ensureBuilt, freePort, runServiceUntilExit, startService } from '../support/compiled-service';

const PROVIDER_CREDENTIAL = 'a-test-provider-credential';

describe('the service refuses to start on an invalid environment', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('exits with a non-zero status and names every offending variable', async () => {
    const result = await runServiceUntilExit({
      APP_PORT: 'not-a-port',
      LOG_LEVEL: 'chatty',
      JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      DATABASE_PASSWORD: '',
    });

    expect(result.code).not.toBe(0);
    expect(result.output).toContain('APP_PORT');
    expect(result.output).toContain('LOG_LEVEL');
    expect(result.output).toContain('JWT_SECRET');
    expect(result.output).toContain('DATABASE_PASSWORD');
  }, 60_000);

  it('prints no value for a secret it rejects', async () => {
    const result = await runServiceUntilExit({
      JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });

    expect(result.code).not.toBe(0);
    expect(result.output).not.toContain('aaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  }, 60_000);

  it('serves no route, because the process never reached the point of listening', async () => {
    const result = await runServiceUntilExit({ APP_PORT: 'not-a-port' });

    expect(result.code).not.toBe(0);
    expect(result.output).not.toContain('"statusCode"');
  }, 60_000);
});

describe('the service refuses to start without the provider values the enabled capability needs', () => {
  beforeAll(() => {
    ensureBuilt();
  }, 120_000);

  it('names the endpoint when it is absent', async () => {
    const result = await runServiceUntilExit({
      AI_ENABLED: 'true',
      OPENAI_BASE_URL: undefined,
      OPENAI_API_KEY: PROVIDER_CREDENTIAL,
    });

    expect(result.code).not.toBe(0);
    expect(result.output).toContain('OPENAI_BASE_URL');
  }, 60_000);

  it('names the credential when it is absent', async () => {
    const result = await runServiceUntilExit({
      AI_ENABLED: 'true',
      OPENAI_API_KEY: undefined,
    });

    expect(result.code).not.toBe(0);
    expect(result.output).toContain('OPENAI_API_KEY');
  }, 60_000);

  it('names the model when it is absent', async () => {
    const result = await runServiceUntilExit({
      AI_ENABLED: 'true',
      OPENAI_MODEL: undefined,
      OPENAI_API_KEY: PROVIDER_CREDENTIAL,
    });

    expect(result.code).not.toBe(0);
    expect(result.output).toContain('OPENAI_MODEL');
  }, 60_000);

  it('starts normally when the reasoning effort is unset', async () => {
    const service = await startService(await freePort(), {
      AI_ENABLED: 'true',
      OPENAI_REASONING_EFFORT: undefined,
      OPENAI_API_KEY: PROVIDER_CREDENTIAL,
    });

    await service.stop();
  }, 60_000);
});
