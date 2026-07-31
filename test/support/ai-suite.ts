import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Logger } from 'nestjs-pino';
import { PARAMS_PROVIDER_TOKEN } from 'nestjs-pino/params';
import { AppModule } from '../../src/app.module';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { AI_SETTINGS, toAiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { buildLoggerOptions } from '../../src/capabilities/service-runtime/logging/logging-options';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { createAccount } from './account';
import { DeterministicProviderDouble } from './deterministic-provider-double';
import { PROVIDER_DOUBLE, ProviderTestingModule } from './provider-testing.module';

   
                                                              
  
                                                                             
                                                                             
                                                                           
  
                                                                               
                                                                     
                                                
  
                                                                            
                                                                          
                                                                            
                               
   

type SwitchableAiSettings = { -readonly [K in keyof AiSettings]: AiSettings[K] };

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

function pendingFor(server: Server, method: HttpMethod, path: string): request.Test {
  switch (method) {
    case 'get':
      return request(server).get(path);
    case 'post':
      return request(server).post(path);
    case 'put':
      return request(server).put(path);
    case 'patch':
      return request(server).patch(path);
    case 'delete':
      return request(server).delete(path);
  }
}

export interface AiCaller {
  readonly id: string;
  readonly email: string;
  readonly token: string;
  readonly authorization: string;
}

export interface AiResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly text: string;
  readonly headers: Record<string, string | string[] | undefined>;
}

export interface AiCall {
  readonly authorization?: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

export interface AiSuite {
  readonly app: INestApplication;
  readonly server: Server;
  readonly provider: DeterministicProviderDouble;
  bodies(): readonly string[];
  issuedBodies(): readonly string[];
  logBuffer(): string;
  tokens(): readonly string[];
  providerCredential(): string | undefined;
  attempts(): Promise<Record<string, unknown>[]>;
  register(email: string): Promise<AiCaller>;
  call(method: HttpMethod, path: string, options?: AiCall): Promise<AiResponse>;
  switchCapability(enabled: boolean): void;
  switchCallBudget(calls: number): void;
  switchQuarantine(mode: 'hash' | 'full'): void;
  quarantineFile(): string;
}

export function registerAiSuite(): () => AiSuite {
  let started: AiSuite | undefined;

  beforeAll(async () => {
    const logLines: string[] = [];
    const bodies: string[] = [];
    const issuedBodies: string[] = [];
    const tokens: string[] = [];
    const settings: SwitchableAiSettings = { ...toAiSettings(loadConfiguration()) };
    const quarantinePath = join(mkdtempSync(join(tmpdir(), 'strata-e2e-quarantine-')), 'quarantine.jsonl');

    settings.quarantinePath = quarantinePath;

    const builder = Test.createTestingModule({ imports: [AppModule, ProviderTestingModule] });

    builder.overrideProvider(PROVIDER_PORT).useValue(PROVIDER_DOUBLE);
    builder.overrideProvider(AI_SETTINGS).useValue(settings);
    builder.overrideProvider(PARAMS_PROVIDER_TOKEN).useValue({
      pinoHttp: {
        ...buildLoggerOptions(loadConfiguration()),
        autoLogging: { ignore: () => true },
        stream: {
          write: (line: string): void => {
            logLines.push(line);
          },
        },
      },
    });

    const testingModule = await builder.compile();
    const app = testingModule.createNestApplication({ bodyParser: false });

    app.setGlobalPrefix(API_PREFIX);
    await app.init();
    app.useLogger(app.get(Logger));

    const server = app.getHttpServer();
    const dataSource = app.get(DataSource);

    async function call(method: HttpMethod, path: string, options: AiCall = {}): Promise<AiResponse> {
      const pending = pendingFor(server, method, path);

      if (options.authorization !== undefined) {
        pending.set('authorization', options.authorization);
      }
      for (const [name, value] of Object.entries(options.headers ?? {})) {
        pending.set(name, value);
      }
      if (options.body !== undefined) {
        pending.send(options.body as object);
      }

      const response = await pending;

      bodies.push(response.text);

      return {
        status: response.status,
        body: response.body as Record<string, unknown>,
        text: response.text,
        headers: response.headers,
      };
    }

    started = {
      app,
      server,
      provider: app.get(DeterministicProviderDouble),
      bodies: () => [...bodies],
      issuedBodies: () => [...issuedBodies],
      logBuffer: () => logLines.join(''),
      tokens: () => [...tokens],
      providerCredential: () => loadConfiguration().aiProvider.apiKey,
      attempts: () => dataSource.query<Record<string, unknown>[]>('SELECT * FROM ai_classifications'),
      register: async (email: string): Promise<AiCaller> => {
        const account = await createAccount(server, email);

        if (account.registrationStatus !== 201) {
          throw new Error(`the account "${email}" could not be registered`);
        }
        if (account.loginStatus !== 200) {
          throw new Error(`the account "${email}" could not log in`);
        }

        bodies.push(JSON.stringify(account.registration));
        issuedBodies.push(JSON.stringify(account.login));

        tokens.push(account.token);

        return {
          id: account.id,
          email: account.email,
          token: account.token,
          authorization: account.authorization,
        };
      },
      call,
      switchCapability: (enabled: boolean): void => {
        settings.enabled = enabled;
      },
      switchCallBudget: (calls: number): void => {
        settings.maxCallsPerRequest = calls;
      },
      switchQuarantine: (mode: 'hash' | 'full'): void => {
        settings.quarantineMode = mode;
      },
      quarantineFile: (): string => quarantinePath,
    };
  });

  beforeEach(async () => {
    const suite = started;

    if (suite === undefined) {
      throw new Error('the AI suite application was not started');
    }

    suite.provider.reset();
    suite.switchCapability(true);
    suite.switchCallBudget(4);
    suite.switchQuarantine('hash');
    rmSync(suite.quarantineFile(), { force: true });
    await suite.app.get(DataSource).query('TRUNCATE TABLE users, tasks, ai_classifications CASCADE');
  });

  afterAll(async () => {
    await started?.app.close();
  });

  return () => {
    if (started === undefined) {
      throw new Error('the AI suite application was not started');
    }
    return started;
  };
}
