import {
  ConfigurationError,
  parseConfiguration,
  readOperatorEnvironment,
} from '../../src/capabilities/service-runtime/configuration/configuration';
import type { ConfigurationFailure } from '../../src/capabilities/service-runtime/configuration/configuration';

const SIGNING_SECRET = 'a-signing-secret-that-is-long-enough';
const DATABASE_PASSWORD = 'a-database-password';
const PROVIDER_ENDPOINT = 'https://provider.example/v1';
const PROVIDER_CREDENTIAL = 'a-provider-credential';
const PROVIDER_MODEL = 'a-provider-model';

   
                                             
  
                                                                              
                                                                             
                                                                      
   
function environment(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    DATABASE_HOST: 'db.internal',
    DATABASE_PORT: '6543',
    DATABASE_NAME: 'strata_operator',
    DATABASE_USER: 'operator',
    DATABASE_PASSWORD,
    OPENAI_MODEL: PROVIDER_MODEL,
    ...overrides,
  };
}

function failuresOf(
  read: (source: NodeJS.ProcessEnv) => unknown,
  source: NodeJS.ProcessEnv,
): readonly ConfigurationFailure[] {
  try {
    read(source);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error.failures;
    }
    throw error;
  }
  throw new Error('the environment was accepted but a rejection was expected');
}

function operatorFailuresOf(source: NodeJS.ProcessEnv): readonly ConfigurationFailure[] {
  return failuresOf(readOperatorEnvironment, source);
}

function serviceFailuresOf(source: NodeJS.ProcessEnv): readonly ConfigurationFailure[] {
  return failuresOf(parseConfiguration, source);
}

describe('the environment an operator tool reads', () => {
  it('reads the database settings, the environment name and the model name', () => {
    const operator = readOperatorEnvironment(environment());

    expect(operator.nodeEnv).toBe('test');
    expect(operator.database).toEqual({
      host: 'db.internal',
      port: 6543,
      name: 'strata_operator',
      user: 'operator',
      password: DATABASE_PASSWORD,
    });
    expect(operator.model).toBe(PROVIDER_MODEL);
  });

  it('is accepted without a signing secret and without a provider credential', () => {
    const operator = readOperatorEnvironment(environment());

    expect(Object.keys(operator).sort()).toEqual(['database', 'model', 'nodeEnv']);
  });

  it('reads the live environment when no source is given', () => {
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_HOST'] = 'db.internal';
    process.env['DATABASE_PORT'] = '6543';
    process.env['DATABASE_NAME'] = 'strata_operator';
    process.env['DATABASE_USER'] = 'operator';
    process.env['DATABASE_PASSWORD'] = DATABASE_PASSWORD;
    process.env['OPENAI_MODEL'] = PROVIDER_MODEL;

    try {
      const operator = readOperatorEnvironment();

      expect(operator.nodeEnv).toBe('test');
      expect(operator.database.port).toBe(6543);
      expect(operator.model).toBe(PROVIDER_MODEL);
    } finally {
      for (const name of [
        'NODE_ENV',
        'DATABASE_HOST',
        'DATABASE_PORT',
        'DATABASE_NAME',
        'DATABASE_USER',
        'DATABASE_PASSWORD',
        'OPENAI_MODEL',
      ]) {
        delete process.env[name];
      }
    }
  });

  it('refuses a malformed variable by name', () => {
    const failures = operatorFailuresOf(environment({ DATABASE_PORT: 'not-a-port' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['DATABASE_PORT']);
    expect(failures[0]?.reason).toContain('number');
  });

  it('discloses no secret when it refuses', () => {
    const failures = operatorFailuresOf(environment({ DATABASE_PASSWORD: '' }));

    expect(failures.map((failure) => failure.variable)).toEqual(['DATABASE_PASSWORD']);
    expect(failures[0]?.received).toBeUndefined();
  });

  it("names a malformed variable the way the service's own read names it", () => {
    const source = environment({
      DATABASE_PORT: 'not-a-port',
      JWT_SECRET: SIGNING_SECRET,
      OPENAI_BASE_URL: PROVIDER_ENDPOINT,
      OPENAI_API_KEY: PROVIDER_CREDENTIAL,
    });

    const operator = operatorFailuresOf(source).find((failure) => failure.variable === 'DATABASE_PORT');
    const service = serviceFailuresOf(source).find((failure) => failure.variable === 'DATABASE_PORT');

    expect(operator?.reason).toBe(service?.reason);
    expect(operator?.received).toBe(service?.received);
  });
});
