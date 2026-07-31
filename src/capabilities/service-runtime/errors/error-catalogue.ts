export interface ErrorDetail {
  readonly field: string;
  readonly message: string;
}

export interface CatalogueEntry {
  readonly status: number;
  readonly message: string;
  readonly retryable: boolean;
}

export const ERROR_CATALOGUE = {
  validation_failed: { status: 400, message: 'The request payload failed validation.', retryable: false },
  unauthorized: { status: 401, message: 'Authentication is required.', retryable: false },
  invalid_credentials: { status: 401, message: 'Invalid email or password.', retryable: false },
  route_not_found: { status: 404, message: 'The requested route does not exist.', retryable: false },
  task_not_found: { status: 404, message: 'Task not found.', retryable: false },
  workflow_not_found: { status: 404, message: 'Workflow not found.', retryable: false },
  workflow_run_not_found: { status: 404, message: 'Workflow run not found.', retryable: false },
  report_not_found: { status: 404, message: 'Report not found.', retryable: false },
  report_not_ready: {
    status: 409,
    message: 'The report is still being drawn.',
    retryable: true,
  },
  report_file_missing: {
    status: 404,
    message: 'The file of the report is no longer held.',
    retryable: false,
  },
  job_not_found: { status: 404, message: 'Job not found.', retryable: false },
  mail_disabled: { status: 503, message: 'The service does not send messages.', retryable: false },
  schedule_not_found: { status: 404, message: 'Schedule not found.', retryable: false },
  method_not_allowed: { status: 405, message: 'The requested method is not allowed for this route.', retryable: false },
  email_already_registered: {
    status: 409,
    message: 'An account already exists for that email address.',
    retryable: false,
  },
  payload_too_large: { status: 413, message: 'The request body exceeds the maximum allowed size.', retryable: false },
  ai_invalid_output: { status: 422, message: 'The provider response could not be validated.', retryable: false },
  ai_invalid_input: {
    status: 422,
    message: 'The classification input could not be rendered.',
    retryable: false,
  },
  schedule_already_exists: {
    status: 409,
    message: 'A schedule with that name already exists.',
    retryable: false,
  },
  ai_request_too_large: {
    status: 422,
    message: 'The request is larger than the input budget allows.',
    retryable: false,
  },
  rate_limited: { status: 429, message: 'The request rate limit was exceeded.', retryable: true },
  internal_error: { status: 500, message: 'An unexpected error occurred.', retryable: false },
  ai_provider_timeout: { status: 504, message: 'The provider did not answer within the time budget.', retryable: true },
  ai_provider_unavailable: { status: 503, message: 'The provider is unavailable.', retryable: true },
  ai_disabled: { status: 503, message: 'The AI capability is disabled.', retryable: true },
} as const satisfies Readonly<Record<string, CatalogueEntry>>;

export type ErrorCode = keyof typeof ERROR_CATALOGUE;

export const ERROR_CODES = Object.keys(ERROR_CATALOGUE) as ErrorCode[];
