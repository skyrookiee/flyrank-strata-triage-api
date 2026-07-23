import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

   
                                                  
  
                                                                     
                                                                            
                                            
   
export function aServiceConfiguration(): ServiceConfiguration {
  return {
    process: { nodeEnv: 'test', port: 3000, logLevel: 'silent', shutdownGraceSeconds: 10 },
    database: {
      host: '127.0.0.1',
      port: 5432,
      name: 'strata_test',
      user: 'strata',
      password: 'a-test-password',
    },
    authentication: {
      jwtSecret: 'a-test-signing-secret-that-is-long-enough',
      jwtExpiresInSeconds: 900,
      refreshTokenExpiresInSeconds: 604800,
      maxFailedAttempts: 5,
      failedAttemptWindowSeconds: 900,
    },
    aiProvider: { mode: 'stub', baseUrl: undefined, apiKey: undefined, model: undefined, reasoningEffort: undefined },
    aiCapability: {
      enabled: false,
      maxOutputTokens: 4000,
      maxInputTokens: 8000,
      attemptTimeoutMs: 10_000,
      totalTimeoutMs: 20_000,
      maxRetries: 2,
      maxConcurrency: 4,
      rateLimitPerMinute: 20,
    },
    transport: { maxRequestBodyBytes: 65_536, corsAllowedOrigins: [] },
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
      backoffMaxMs: 60000,
      maxConcurrency: 1,
    },
  };
}
