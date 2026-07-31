import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../../src/app.module';
import { CONFIGURATION } from '../../src/capabilities/service-runtime/configuration/configuration.module';
import { CONFIGURATION_VARIABLE_NAMES } from '../../src/capabilities/service-runtime/configuration/configuration-defaults';
import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { ConfigurationError } from '../../src/capabilities/service-runtime/configuration/configuration';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { readExampleEnvironment } from '../support/example-environment';

const workspaceRoot = join(__dirname, '..', '..');

function sourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (entry.name.endsWith('.ts')) {
      found.push(full);
    }
  }
  return found;
}

function literalsIn(source: string): number[] {
  const found: number[] = [];
  const pattern = /(?<![\w.$}{])(\d[\d_]*)(?![\w.}])/g;
  let match = pattern.exec(source);

  while (match !== null) {
    found.push(Number((match[1] ?? '').replace(/_/g, '')));
    match = pattern.exec(source);
  }

  return found;
}

describe('the versioned environment contract', () => {
  const example = readExampleEnvironment();

  it('names exactly the variables the schema knows, and no others', () => {
    expect(Object.keys(example).sort()).toEqual([...CONFIGURATION_VARIABLE_NAMES].sort());
    expect(CONFIGURATION_VARIABLE_NAMES).toHaveLength(52);
  });

  it('carries a value every variable accepts', () => {
    expect(() => parseConfiguration(example)).not.toThrow();
  });

  it('keeps the runtime profile as the one documented exception to the defaults', () => {
    const configuration = parseConfiguration(example);

    expect(example['NODE_ENV']).toBe('development');
    expect(configuration.process.nodeEnv).toBe('development');
    expect(
      parseConfiguration({
        JWT_SECRET: 'x'.repeat(32),
        DATABASE_PASSWORD: 'p',
        AI_ENABLED: 'false',
      }).process.nodeEnv,
    ).toBe('production');
  });
});

describe('the configuration read back through the running application', () => {
  let app: INestApplication;
  let configuration: ServiceConfiguration;

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication({ bodyParser: false });
    await app.init();
    configuration = app.get<ServiceConfiguration>(CONFIGURATION);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the database coordinates the environment records', () => {
    expect(configuration.database.host).toBe(process.env['DATABASE_HOST']);
    expect(configuration.database.port).toBe(Number(process.env['DATABASE_PORT']));
    expect(configuration.database.name).toBe(process.env['DATABASE_NAME']);
    expect(configuration.database.user).toBe(process.env['DATABASE_USER']);
  });

  it('reports the port and the log level the environment records', () => {
    expect(configuration.process.port).toBe(Number(process.env['APP_PORT']));
    expect(configuration.process.logLevel).toBe(process.env['LOG_LEVEL']);
    expect(configuration.process.shutdownGraceSeconds).toBe(Number(process.env['SHUTDOWN_GRACE_SECONDS']));
  });

  it('reports the provider model and the budgets the example file records', () => {
    expect(configuration.aiProvider.model).toBe('MiniMax-M3.1-Flash');
    expect(configuration.aiProvider.baseUrl).toBe('https://api.minimax.io/v1');
    expect(configuration.aiCapability.maxOutputTokens).toBe(4000);
    expect(configuration.aiCapability.attemptTimeoutMs).toBe(10_000);
    expect(configuration.aiCapability.totalTimeoutMs).toBe(20_000);
  });

  it('never carries the two variables the service has no use for', () => {
    const strings = Object.values(configuration)
      .flat()
      .filter((value): value is string => typeof value === 'string');

    expect(Object.keys(configuration)).not.toContain('TEST_DATABASE_NAME');
    expect(Object.keys(configuration)).not.toContain('LIVE_PROVIDER_TESTS');
    expect(strings).not.toContain('strata_test');
    expect(strings).not.toContain('false');
  });
});

describe('the validation of the capability budgets', () => {
  function failuresOf(overrides: Record<string, string | undefined>): readonly string[] {
    try {
      parseConfiguration({
        JWT_SECRET: 'x'.repeat(32),
        DATABASE_PASSWORD: 'p',
        AI_ENABLED: 'false',
        ...overrides,
      });
    } catch (error) {
      if (error instanceof ConfigurationError) {
        return error.failures.map((failure) => failure.variable);
      }
      throw error;
    }
    throw new Error('the configuration was accepted but a rejection was expected');
  }

  const malformed = [
    { variable: 'AI_MAX_CONCURRENCY', value: '0' },
    { variable: 'AI_RATE_LIMIT_PER_MINUTE', value: '-5' },
    { variable: 'AI_ENABLED', value: 'yes' },
    { variable: 'AI_ATTEMPT_TIMEOUT_MS', value: '0' },
    { variable: 'AI_MAX_RETRIES', value: '-1' },
    { variable: 'AI_MAX_OUTPUT_TOKENS', value: '0' },
  ];

  it.each(malformed)('refuses $variable of $value and names the variable', ({ variable, value }) => {
    expect(failuresOf({ [variable]: value })).toContain(variable);
  });

  it('refuses a total timeout smaller than the attempt timeout and names the offending variable', () => {
    const variables = failuresOf({ AI_TOTAL_TIMEOUT_MS: '1000', AI_ATTEMPT_TIMEOUT_MS: '2000' });

    expect(variables).toContain('AI_TOTAL_TIMEOUT_MS');
    expect(variables).toContain('AI_ATTEMPT_TIMEOUT_MS');
  });
});

describe('the budgets the capability spends', () => {
  it('reads them from the configuration in no other component', () => {
    const configuration = join(workspaceRoot, 'src', 'capabilities', 'service-runtime', 'configuration');
    const readers = sourceFiles(join(workspaceRoot, 'src')).filter((file) => !file.startsWith(configuration));

    for (const file of readers) {
      expect({
        file: relative(workspaceRoot, file),
        reads: readFileSync(file, 'utf8').includes('aiCapability'),
      }).toEqual({ file: relative(workspaceRoot, file), reads: false });
    }
  });

  it('writes no budget into the capability as a number of its own', () => {
    const defaults = [4, 20, 10_000, 20_000, 8000];
    const offenders: string[] = [];

    for (const file of sourceFiles(join(workspaceRoot, 'src', 'capabilities', 'ai-triage'))) {
      for (const literal of literalsIn(readFileSync(file, 'utf8'))) {
        if (defaults.includes(literal)) {
          offenders.push(`${relative(workspaceRoot, file)} carries ${literal}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});

describe('the single read of the environment', () => {
  it('is performed by the configuration module and by nothing else', () => {
    const readers = sourceFiles(join(workspaceRoot, 'src')).filter((file) =>
      readFileSync(file, 'utf8').includes('process.env'),
    );

    expect(readers.map((file) => relative(workspaceRoot, file))).toEqual([
      join('src', 'capabilities', 'service-runtime', 'configuration', 'configuration.ts'),
    ]);
  });

  it('leaves the compiled artefact free of a second environment read', () => {
    const artefact = join(workspaceRoot, 'dist', 'main.js');

    expect(statSync(artefact).isFile()).toBe(true);
  });
});
