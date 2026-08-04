import type { z } from 'zod';
import { CONFIGURATION_DEFAULTS, CONFIGURATION_VARIABLE_NAMES, isConfigurationSecret } from './configuration-defaults';
import { environmentSchema, operatorEnvironmentSchema } from './configuration.schema';

export interface ServiceConfiguration {
  readonly process: {
    readonly nodeEnv: 'development' | 'test' | 'production';
    readonly port: number;
    readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
    readonly shutdownGraceSeconds: number;
  };
  readonly database: {
    readonly host: string;
    readonly port: number;
    readonly name: string;
    readonly user: string;
    readonly password: string;
  };
  readonly authentication: {
    readonly jwtSecret: string;
    readonly jwtExpiresInSeconds: number;
    readonly refreshTokenExpiresInSeconds: number;
    readonly maxFailedAttempts: number;
    readonly maxFailedAttemptsPerIp?: number;
    readonly failedAttemptWindowSeconds: number;
  };
  readonly aiProvider: {
    readonly mode: 'remote' | 'stub';
    readonly baseUrl: string | undefined;
    readonly apiKey: string | undefined;
    readonly model: string | undefined;
    readonly reasoningEffort: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | undefined;
  };
  readonly aiCapability: {
    readonly enabled: boolean;
    readonly maxOutputTokens: number;
    readonly maxInputTokens: number;
    readonly attemptTimeoutMs: number;
    readonly totalTimeoutMs: number;
    readonly maxRetries: number;
    readonly maxConcurrency: number;
    readonly rateLimitPerMinute: number;
    readonly temperature?: number;
    readonly maxCallsPerRequest?: number;
    readonly quarantinePath?: string;
    readonly quarantineMode?: 'hash' | 'full';
    readonly stubModelName?: string;
  };
  readonly transport: {
    readonly maxRequestBodyBytes: number;
    readonly corsAllowedOrigins: readonly string[];
  };
  readonly observability?: {
       
                                                                          
                                                                             
                                                                           
       
    readonly metricsPublic: boolean;
  };
  readonly reporting: {
    readonly storagePath: string;
    readonly retentionDays: number;
  };
  readonly public: {
    readonly baseUrl: string;
  };
  readonly mail: {
    readonly enabled: boolean;
    readonly host: string;
    readonly port: number;
    readonly from: string;
    readonly secure: boolean;
  };
  readonly jobs: {
    readonly workerEnabled: boolean;
    readonly maintenanceIntervalMs: number;
    readonly pollIntervalMs: number;
    readonly leaseSeconds: number;
    readonly maxAttempts: number;
    readonly backoffBaseMs: number;
    readonly backoffMaxMs: number;
    readonly maxConcurrency: number;
    readonly heartbeatIntervalMs?: number;
  };
  readonly workflowRuns?: {
       
                                                                           
      
                                                                               
                                                                              
                                                                             
                          
       
    readonly syncMaxNodes: number;
  };
}

export interface ConfigurationFailure {
  readonly variable: string;
  readonly reason: string;
  readonly received: string | undefined;
}

export class ConfigurationError extends Error {
  readonly failures: readonly ConfigurationFailure[];

  constructor(failures: readonly ConfigurationFailure[]) {
    super('the configuration is invalid');
    this.name = 'ConfigurationError';
    this.failures = failures;
  }
}

export function formatConfigurationFailures(failures: readonly ConfigurationFailure[]): string {
  return failures
    .map((failure) => {
      const received = failure.received === undefined ? '' : `, received "${failure.received}"`;
      return `${failure.variable}: ${failure.reason}${received}`;
    })
    .join('\n');
}

function readVariables(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};

  for (const name of CONFIGURATION_VARIABLE_NAMES) {
    const raw = source[name];
    const hasDefault = CONFIGURATION_DEFAULTS[name] !== undefined;
    values[name] = raw === undefined || (hasDefault && raw.trim() === '') ? undefined : raw;
  }

  return values;
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      freeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

   
                                      
  
                                                                               
                                                                            
                                                                            
                                                      
   
function readEnvironment<TParsed>(source: NodeJS.ProcessEnv, schema: z.ZodType<TParsed, unknown>): TParsed {
  const values = readVariables(source);
  const result = schema.safeParse(values);

  if (!result.success) {
    const failures = result.error.issues.map((issue) => {
      const variable = String(issue.path[0] ?? 'environment');
      return {
        variable,
        reason: issue.message,
        received: isConfigurationSecret(variable) ? undefined : values[variable],
      } satisfies ConfigurationFailure;
    });
    throw new ConfigurationError(failures);
  }

  return result.data;
}

export function parseConfiguration(source: NodeJS.ProcessEnv): ServiceConfiguration {
  const parsed = readEnvironment(source, environmentSchema);
  const failures: ConfigurationFailure[] = [];

  if (parsed.AI_TOTAL_TIMEOUT_MS < parsed.AI_ATTEMPT_TIMEOUT_MS) {
    failures.push({
      variable: 'AI_TOTAL_TIMEOUT_MS',
      reason: 'must be at least as large as AI_ATTEMPT_TIMEOUT_MS',
      received: undefined,
    });
    failures.push({
      variable: 'AI_ATTEMPT_TIMEOUT_MS',
      reason: 'must not be larger than AI_TOTAL_TIMEOUT_MS',
      received: undefined,
    });
  }

  if (parsed.AI_ENABLED && parsed.AI_PROVIDER === 'remote') {
    if (parsed.OPENAI_BASE_URL === undefined) {
      failures.push({
        variable: 'OPENAI_BASE_URL',
        reason: 'is required while the remote provider is selected',
        received: undefined,
      });
    }

    if (parsed.OPENAI_MODEL === undefined) {
      failures.push({
        variable: 'OPENAI_MODEL',
        reason: 'is required while the remote provider is selected',
        received: undefined,
      });
    }

    if (parsed.OPENAI_API_KEY === undefined || parsed.OPENAI_API_KEY === '') {
      failures.push({
        variable: 'OPENAI_API_KEY',
        reason: 'is required while the remote provider is selected',
        received: undefined,
      });
    }
  }

  if (failures.length > 0) {
    throw new ConfigurationError(failures);
  }

  return freeze({
    process: {
      nodeEnv: parsed.NODE_ENV,
      port: parsed.APP_PORT,
      logLevel: parsed.LOG_LEVEL,
      shutdownGraceSeconds: parsed.SHUTDOWN_GRACE_SECONDS,
    },
    database: {
      host: parsed.DATABASE_HOST,
      port: parsed.DATABASE_PORT,
      name: parsed.DATABASE_NAME,
      user: parsed.DATABASE_USER,
      password: parsed.DATABASE_PASSWORD,
    },
    authentication: {
      jwtSecret: parsed.JWT_SECRET,
      jwtExpiresInSeconds: parsed.JWT_EXPIRES_IN_SECONDS,
      refreshTokenExpiresInSeconds: parsed.AUTH_REFRESH_TOKEN_EXPIRES_IN_SECONDS,
      maxFailedAttempts: parsed.AUTH_MAX_FAILED_ATTEMPTS,
      maxFailedAttemptsPerIp: parsed.AUTH_MAX_FAILED_ATTEMPTS_PER_IP,
      failedAttemptWindowSeconds: parsed.AUTH_FAILED_ATTEMPT_WINDOW_SECONDS,
    },
    aiProvider: {
      mode: parsed.AI_PROVIDER,
      baseUrl: parsed.OPENAI_BASE_URL,
      apiKey: parsed.OPENAI_API_KEY === '' ? undefined : parsed.OPENAI_API_KEY,
      model: parsed.OPENAI_MODEL,
      reasoningEffort: parsed.OPENAI_REASONING_EFFORT,
    },
    aiCapability: {
      enabled: parsed.AI_ENABLED,
      maxOutputTokens: parsed.AI_MAX_OUTPUT_TOKENS,
      maxInputTokens: parsed.AI_MAX_INPUT_TOKENS,
      attemptTimeoutMs: parsed.AI_ATTEMPT_TIMEOUT_MS,
      totalTimeoutMs: parsed.AI_TOTAL_TIMEOUT_MS,
      maxRetries: parsed.AI_MAX_RETRIES,
      maxConcurrency: parsed.AI_MAX_CONCURRENCY,
      rateLimitPerMinute: parsed.AI_RATE_LIMIT_PER_MINUTE,
      temperature: parsed.AI_TEMPERATURE,
      maxCallsPerRequest: parsed.AI_MAX_CALLS_PER_REQUEST,
      quarantinePath: parsed.AI_QUARANTINE_PATH,
      quarantineMode: parsed.AI_QUARANTINE_MODE,
      stubModelName: parsed.AI_STUB_MODEL_NAME,
    },
    transport: {
      maxRequestBodyBytes: parsed.MAX_REQUEST_BODY_BYTES,
      corsAllowedOrigins: parsed.CORS_ALLOWED_ORIGINS,
    },
    observability: {
      metricsPublic: parsed.METRICS_PUBLIC,
    },
    reporting: {
      storagePath: parsed.REPORT_STORAGE_PATH,
      retentionDays: parsed.REPORT_RETENTION_DAYS,
    },
    public: {
      baseUrl: parsed.PUBLIC_BASE_URL.replace(/\/+$/, ''),
    },
    mail: {
      enabled: parsed.MAIL_ENABLED,
      host: parsed.MAIL_HOST,
      port: parsed.MAIL_PORT,
      from: parsed.MAIL_FROM,
      secure: parsed.MAIL_SECURE,
    },
    jobs: {
      workerEnabled: parsed.WORKER_ENABLED,
      maintenanceIntervalMs: parsed.MAINTENANCE_INTERVAL_MS,
      pollIntervalMs: parsed.JOB_POLL_INTERVAL_MS,
      leaseSeconds: parsed.JOB_LEASE_SECONDS,
      maxAttempts: parsed.JOB_MAX_ATTEMPTS,
      backoffBaseMs: parsed.JOB_BACKOFF_BASE_MS,
      backoffMaxMs: parsed.JOB_BACKOFF_MAX_MS,
      maxConcurrency: parsed.JOB_MAX_CONCURRENCY,
      heartbeatIntervalMs: parsed.JOB_HEARTBEAT_INTERVAL_MS,
    },
    workflowRuns: {
      syncMaxNodes: parsed.WORKFLOW_RUN_SYNC_MAX_NODES,
    },
  });
}

let loaded: ServiceConfiguration | undefined;

export function loadConfiguration(): ServiceConfiguration {
  if (loaded === undefined) {
    loaded = parseConfiguration(process.env);
  }
  return loaded;
}

export interface OperatorEnvironment {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly database: ServiceConfiguration['database'];
  readonly model: string | undefined;
}

export function readOperatorEnvironment(source: NodeJS.ProcessEnv = process.env): OperatorEnvironment {
  const parsed = readEnvironment(source, operatorEnvironmentSchema);

  return {
    nodeEnv: parsed.NODE_ENV,
    database: {
      host: parsed.DATABASE_HOST,
      port: parsed.DATABASE_PORT,
      name: parsed.DATABASE_NAME,
      user: parsed.DATABASE_USER,
      password: parsed.DATABASE_PASSWORD,
    },
    model: parsed.OPENAI_MODEL,
  };
}
