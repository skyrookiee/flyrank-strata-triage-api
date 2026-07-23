import { Test } from '@nestjs/testing';
import { AiTriageModule } from '../../src/capabilities/ai-triage/ai-triage.module';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { StubProvider } from '../../src/capabilities/ai-triage/provider/stub-provider';
import { CONFIGURATION } from '../../src/capabilities/service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

   
                                          
  
                                                                             
                                                                             
                                                                              
                                        
  
                                                                              
                                                                        
   

function configuration(mode: 'remote' | 'stub'): ServiceConfiguration {
  return {
    process: {
      nodeEnv: 'test',
      port: 3000,
      logLevel: 'silent',
      shutdownGraceSeconds: 10,
    },
    database: {
      host: '127.0.0.1',
      port: 5432,
      name: 'strata_test',
      user: 'strata',
      password: 'a-test-password',
    },
    authentication: {
      jwtSecret: 'a-signing-secret-that-is-long-enough',
      jwtExpiresInSeconds: 900,
      refreshTokenExpiresInSeconds: 900,
      maxFailedAttempts: 5,
      failedAttemptWindowSeconds: 900,
    },
    aiProvider: {
      mode,
      baseUrl: 'https://provider.example/v1',
      apiKey: 'a-provider-credential',
      model: 'a-model',
      reasoningEffort: 'medium',
    },
    aiCapability: {
      enabled: true,
      maxOutputTokens: 4000,
      maxInputTokens: 8000,
      attemptTimeoutMs: 10_000,
      totalTimeoutMs: 20_000,
      maxRetries: 2,
      maxConcurrency: 4,
      rateLimitPerMinute: 20,
    },
    transport: {
      maxRequestBodyBytes: 65_536,
      corsAllowedOrigins: [],
    },
    reporting: { storagePath: './.strata-reports', retentionDays: 90 },
    public: {
      baseUrl: 'http://localhost:3000',
    },

    mail: {
      enabled: false,
      host: '127.0.0.1',
      port: 1025,
      from: 'strata@example.com',
      secure: false,
    },

    jobs: {
      workerEnabled: true,
      maintenanceIntervalMs: 3_600_000,
      pollIntervalMs: 0,
      leaseSeconds: 60,
      maxAttempts: 3,
      backoffBaseMs: 1000,
      backoffMaxMs: 60_000,
      maxConcurrency: 1,
    },
  };
}

async function moduleWith(mode: 'remote' | 'stub') {
  return Test.createTestingModule({ imports: [AiTriageModule] })
    .overrideProvider(CONFIGURATION)
    .useValue(configuration(mode))
    .compile();
}

describe('the provider the configuration selects', () => {
  it('binds the adapter when the remote provider is selected', async () => {
    const module = await moduleWith('remote');

    expect(module.get(PROVIDER_PORT)).toBeInstanceOf(ProviderAdapter);
  });

  it('binds the local provider when the local provider is selected', async () => {
    const module = await moduleWith('stub');

    expect(module.get(PROVIDER_PORT)).toBeInstanceOf(StubProvider);
  });

  it('classifies a task with the local provider without reaching a model', async () => {
    const module = await moduleWith('stub');
    const operation = module.get(ClassificationOperation);

    const outcome = await operation.classify({
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging after the Friday payment deploy.',
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });

    expect(outcome.status).toBe('success');
  });

  it('records no model against a local answer, because no model was asked', async () => {
    const module = await moduleWith('stub');
    const operation = module.get(ClassificationOperation);

    const outcome = await operation.classify({
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging after the Friday payment deploy.',
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });

    expect(outcome.model).toBe('');
    expect(outcome.inputTokens).toBeUndefined();
    expect(outcome.outputTokens).toBeUndefined();
  });

  it('decides a question with the local provider without reaching a model', async () => {
    const module = await moduleWith('stub');
    const operation = module.get(DecisionOperation);

    const outcome = await operation.decide({
      question: 'Is this a defect rather than a feature request?',
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging after the Friday payment deploy.',
    });

    expect(outcome.status).toBe('success');
  });
});
