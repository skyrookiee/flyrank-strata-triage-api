import { ERROR_CATALOGUE } from './error-catalogue';
import type { ErrorCode } from './error-catalogue';
import type { ErrorDetail } from './error-catalogue';

export class ServiceError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: readonly ErrorDetail[] | null;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ErrorCode, message?: string, details?: readonly ErrorDetail[] | null, retryAfterSeconds?: number) {
    super(message ?? ERROR_CATALOGUE[code].message);
    this.name = new.target.name;
    this.code = code;
    this.status = ERROR_CATALOGUE[code].status;
    this.details = details ?? null;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ValidationFailedError extends ServiceError {
  constructor(details?: readonly ErrorDetail[] | null) {
    super('validation_failed', undefined, details);
  }
}

export class UnauthorizedError extends ServiceError {
  constructor() {
    super('unauthorized');
  }
}

export class InvalidCredentialsError extends ServiceError {
  constructor() {
    super('invalid_credentials');
  }
}

export class RouteNotFoundError extends ServiceError {
  constructor() {
    super('route_not_found');
  }
}

export class TaskNotFoundError extends ServiceError {
  constructor() {
    super('task_not_found');
  }
}

export class WorkflowNotFoundError extends ServiceError {
  constructor() {
    super('workflow_not_found');
  }
}

export class WorkflowRunNotFoundError extends ServiceError {
  constructor() {
    super('workflow_run_not_found');
  }
}

export class ReportNotReadyError extends ServiceError {
  constructor() {
    super('report_not_ready');
  }
}

export class ReportNotFoundError extends ServiceError {
  constructor() {
    super('report_not_found');
  }
}

export class ReportFileMissingError extends ServiceError {
  constructor() {
    super('report_file_missing');
  }
}

export class JobNotFoundError extends ServiceError {
  constructor() {
    super('job_not_found');
  }
}

export class ScheduleNotFoundError extends ServiceError {
  constructor() {
    super('schedule_not_found');
  }
}

export class MailDisabledError extends ServiceError {
  constructor() {
    super('mail_disabled');
  }
}

export class MethodNotAllowedError extends ServiceError {
  constructor() {
    super('method_not_allowed');
  }
}

export class EmailAlreadyRegisteredError extends ServiceError {
  constructor() {
    super('email_already_registered');
  }
}

export class PayloadTooLargeError extends ServiceError {
  constructor() {
    super('payload_too_large');
  }
}

export class AiInvalidOutputError extends ServiceError {
  constructor() {
    super('ai_invalid_output');
  }
}

export class AiInvalidInputError extends ServiceError {
  constructor(details?: readonly ErrorDetail[] | null) {
    super('ai_invalid_input', undefined, details);
  }
}

export class ScheduleAlreadyExistsError extends ServiceError {
  constructor() {
    super('schedule_already_exists');
  }
}

export class AiRequestTooLargeError extends ServiceError {
  constructor() {
    super('ai_request_too_large');
  }
}

export class RateLimitedError extends ServiceError {
  constructor(retryAfterSeconds: number) {
    super('rate_limited', undefined, undefined, retryAfterSeconds);
  }
}

export class InternalError extends ServiceError {
  constructor() {
    super('internal_error');
  }
}

export class AiProviderTimeoutError extends ServiceError {
  constructor() {
    super('ai_provider_timeout');
  }
}

export class AiProviderUnavailableError extends ServiceError {
  constructor(retryAfterSeconds?: number) {
    super('ai_provider_unavailable', undefined, undefined, retryAfterSeconds);
  }
}

export class AiDisabledError extends ServiceError {
  constructor() {
    super('ai_disabled');
  }
}
