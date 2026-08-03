import { z } from 'zod';
import { isOneOf } from '../names';

export const NODE_ENVIRONMENTS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh'] as const;
export const PROVIDER_MODES = ['remote', 'stub'] as const;
export const TRUTHY_TOKENS = ['true', '1', 'yes', 'on'] as const;
export const FALSEY_TOKENS = ['false', '0', 'no', 'off'] as const;
export const BOOLEAN_TOKENS = [...TRUTHY_TOKENS, ...FALSEY_TOKENS] as const;

function oneOf(values: readonly string[]) {
  return { errorMap: () => ({ message: `expected one of ${values.join(', ')}` }) };
}

function text(fallback: string) {
  return z.string({ required_error: 'is required' }).min(1, 'must not be empty').default(fallback);
}

function integer(fallback: number, minimum: number, maximum: number) {
  return z.coerce
    .number({ invalid_type_error: 'expected a number' })
    .int('expected an integer')
    .min(minimum, `expected at least ${minimum}`)
    .max(maximum, `expected at most ${maximum}`)
    .default(fallback);
}

function flag(fallback: 'true' | 'false') {
  return z
    .enum(BOOLEAN_TOKENS, oneOf(BOOLEAN_TOKENS))
    .default(fallback)
    .transform((value) => isOneOf(value, TRUTHY_TOKENS));
}

function email() {
  return z
    .string({ required_error: 'is required' })
    .min(3, 'must not be empty')
    .email('must be an email address')
    .default('strata@example.com');
}

function decimal(fallback: number, minimum: number, maximum: number) {
  return z.coerce
    .number({ invalid_type_error: 'expected a number' })
    .min(minimum, `expected at least ${minimum}`)
    .max(maximum, `expected at most ${maximum}`)
    .default(fallback);
}

function switchFlag(fallback: 'true' | 'false') {
  const tokens = ['true', 'false'] as const;

  return z
    .enum(tokens, oneOf(tokens))
    .default(fallback)
    .transform((value) => value === 'true');
}

function splitOrigins(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function isValidOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host.length > 0;
  } catch {
    return false;
  }
}

export const environmentSchema = z.object({
  NODE_ENV: z.enum(NODE_ENVIRONMENTS, oneOf(NODE_ENVIRONMENTS)).default('production'),
  APP_PORT: integer(3000, 1, 65535),
  LOG_LEVEL: z.enum(LOG_LEVELS, oneOf(LOG_LEVELS)).default('info'),
  SHUTDOWN_GRACE_SECONDS: integer(10, 1, 65535),
  DATABASE_HOST: text('127.0.0.1'),
  DATABASE_PORT: integer(5432, 1, 65535),
  DATABASE_NAME: text('strata'),
  DATABASE_USER: text('strata'),
  DATABASE_PASSWORD: z.string({ required_error: 'is required' }).min(1, 'must not be empty'),
  TEST_DATABASE_NAME: text('strata_test'),
  JWT_SECRET: z.string({ required_error: 'is required' }).min(32, 'expected at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: integer(900, 1, 86_400),
  AUTH_REFRESH_TOKEN_EXPIRES_IN_SECONDS: integer(604_800, 1, 31_536_000),
  AUTH_MAX_FAILED_ATTEMPTS: integer(5, 1, 1000),
  AUTH_MAX_FAILED_ATTEMPTS_PER_IP: integer(50, 1, 100_000),
  AUTH_FAILED_ATTEMPT_WINDOW_SECONDS: integer(900, 1, 86_400),
  OPENAI_BASE_URL: z.string({ required_error: 'is required' }).trim().url('expected an absolute URL').optional(),
  OPENAI_API_KEY: z.string({ required_error: 'is required' }).optional(),
  OPENAI_MODEL: z.string({ required_error: 'is required' }).trim().min(1, 'must not be empty').optional(),
  OPENAI_REASONING_EFFORT: z.enum(REASONING_EFFORTS, oneOf(REASONING_EFFORTS)).optional(),
  AI_ENABLED: switchFlag('true'),
  AI_PROVIDER: z.enum(PROVIDER_MODES, oneOf(PROVIDER_MODES)).default('remote'),
  AI_TEMPERATURE: decimal(0.2, 0, 2),
  AI_MAX_OUTPUT_TOKENS: integer(4000, 1, 1_000_000),
  AI_MAX_INPUT_TOKENS: integer(8000, 1, 1_000_000),
  AI_ATTEMPT_TIMEOUT_MS: integer(10_000, 1, 1_000_000),
  AI_TOTAL_TIMEOUT_MS: integer(20_000, 1, 1_000_000),
  AI_MAX_RETRIES: integer(2, 0, 10),
  AI_MAX_CONCURRENCY: integer(4, 1, 1024),
  AI_RATE_LIMIT_PER_MINUTE: integer(20, 1, 100_000),
  AI_MAX_CALLS_PER_REQUEST: integer(4, 1, 8),
  AI_QUARANTINE_PATH: text('logs/quarantine.jsonl'),
  AI_QUARANTINE_MODE: z.enum(['hash', 'full']).default('hash'),
  AI_STUB_MODEL_NAME: text('stub'),
  MAX_REQUEST_BODY_BYTES: integer(65_536, 1, 100_000_000),
  CORS_ALLOWED_ORIGINS: z
    .string({ required_error: 'is required' })
    .default('')
    .transform(splitOrigins)
    .refine(
      (entries) => entries.every(isValidOrigin),
      (entries) => ({
        message: `expected a comma-separated list of valid origins, received "${entries.find((entry) => !isValidOrigin(entry))}"`,
      }),
    ),
  LIVE_PROVIDER_TESTS: flag('false'),
  REPORT_STORAGE_PATH: text('./.strata-reports'),
  REPORT_RETENTION_DAYS: integer(90, 1, 3650),
  MAINTENANCE_INTERVAL_MS: integer(3_600_000, 60_000, 86_400_000),
  JOB_POLL_INTERVAL_MS: integer(1000, 0, 600_000),
  JOB_LEASE_SECONDS: integer(60, 1, 3600),
  JOB_MAX_ATTEMPTS: integer(3, 1, 100),
  JOB_BACKOFF_BASE_MS: integer(1000, 1, 600_000),
  JOB_BACKOFF_MAX_MS: integer(60000, 1, 3_600_000),
  JOB_MAX_CONCURRENCY: integer(2, 1, 32),
  JOB_HEARTBEAT_INTERVAL_MS: integer(60_000, 1000, 3_600_000),
  WORKFLOW_RUN_SYNC_MAX_NODES: integer(0, 0, 50),
  WORKER_ENABLED: flag('true'),
  MAIL_ENABLED: flag('false'),
  MAIL_HOST: text('127.0.0.1'),
  MAIL_PORT: integer(1025, 1, 65_535),
  MAIL_FROM: email(),
  MAIL_SECURE: flag('false'),
  PUBLIC_BASE_URL: text('http://localhost:3000'),
});

export type ParsedEnvironment = z.infer<typeof environmentSchema>;

   
                                        
  
                                                                               
                                                                               
                                                                          
                                                                           
                                                 
   
export const operatorEnvironmentSchema = environmentSchema.pick({
  NODE_ENV: true,
  DATABASE_HOST: true,
  DATABASE_PORT: true,
  DATABASE_NAME: true,
  DATABASE_USER: true,
  DATABASE_PASSWORD: true,
  OPENAI_MODEL: true,
});
