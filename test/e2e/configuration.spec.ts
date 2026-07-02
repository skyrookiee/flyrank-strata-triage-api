import { ensureBuilt, runServiceUntilExit } from '../support/compiled-service';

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
  });

  it('prints no value for a secret it rejects', async () => {
    const result = await runServiceUntilExit({
      JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });

    expect(result.code).not.toBe(0);
    expect(result.output).not.toContain('aaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  });

  it('serves no route, because the process never reached the point of listening', async () => {
    const result = await runServiceUntilExit({ APP_PORT: 'not-a-port' });

    expect(result.code).not.toBe(0);
    expect(result.output).not.toContain('"statusCode"');
  });
});
