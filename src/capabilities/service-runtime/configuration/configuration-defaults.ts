import { isOneOf } from '../names';

export const CONFIGURATION_DEFAULTS = {
  NODE_ENV: 'production',
  APP_PORT: '3000',
  LOG_LEVEL: 'info',
  SHUTDOWN_GRACE_SECONDS: '10',
  DATABASE_HOST: '127.0.0.1',
  DATABASE_PORT: '5432',
  DATABASE_NAME: 'strata',
  DATABASE_USER: 'strata',
  DATABASE_PASSWORD: undefined,
  TEST_DATABASE_NAME: 'strata_test',
  JWT_SECRET: undefined,
  JWT_EXPIRES_IN_SECONDS: '900',
  AUTH_REFRESH_TOKEN_EXPIRES_IN_SECONDS: '604800',
  AUTH_MAX_FAILED_ATTEMPTS: '5',
  AUTH_FAILED_ATTEMPT_WINDOW_SECONDS: '900',
  OPENAI_BASE_URL: undefined,
  OPENAI_API_KEY: undefined,
  OPENAI_MODEL: undefined,
  OPENAI_REASONING_EFFORT: undefined,
  AI_ENABLED: 'true',
  AI_PROVIDER: 'remote',
  AI_TEMPERATURE: '0.2',
  AI_MAX_OUTPUT_TOKENS: '4000',
  AI_MAX_INPUT_TOKENS: '8000',
  AI_ATTEMPT_TIMEOUT_MS: '10000',
  AI_TOTAL_TIMEOUT_MS: '20000',
  AI_MAX_RETRIES: '2',
  AI_MAX_CONCURRENCY: '4',
  AI_RATE_LIMIT_PER_MINUTE: '20',
  AI_MAX_CALLS_PER_REQUEST: '4',
  AI_QUARANTINE_PATH: 'logs/quarantine.jsonl',
  AI_QUARANTINE_MODE: 'hash',
  AI_STUB_MODEL_NAME: 'stub',
  MAX_REQUEST_BODY_BYTES: '65536',
  CORS_ALLOWED_ORIGINS: '',
  LIVE_PROVIDER_TESTS: 'false',
  REPORT_STORAGE_PATH: './.strata-reports',
  REPORT_RETENTION_DAYS: '90',
  MAINTENANCE_INTERVAL_MS: '3600000',
  JOB_POLL_INTERVAL_MS: '1000',
  JOB_LEASE_SECONDS: '60',
  JOB_MAX_ATTEMPTS: '3',
  JOB_BACKOFF_BASE_MS: '1000',
  JOB_BACKOFF_MAX_MS: '60000',
  JOB_MAX_CONCURRENCY: '2',
  WORKER_ENABLED: 'true',
  MAIL_ENABLED: 'false',
  MAIL_HOST: '127.0.0.1',
  MAIL_PORT: '1025',
  MAIL_FROM: 'strata@example.com',
  MAIL_SECURE: 'false',
  PUBLIC_BASE_URL: 'http://localhost:3000',
} as const;

export type ConfigurationVariableName = keyof typeof CONFIGURATION_DEFAULTS;

export const CONFIGURATION_VARIABLE_NAMES = Object.keys(CONFIGURATION_DEFAULTS) as ConfigurationVariableName[];

export const CONFIGURATION_SECRETS: readonly ConfigurationVariableName[] = [
  'DATABASE_PASSWORD',
  'JWT_SECRET',
  'OPENAI_API_KEY',
];

export function isConfigurationSecret(name: string): boolean {
  return isOneOf(name, CONFIGURATION_SECRETS);
}
