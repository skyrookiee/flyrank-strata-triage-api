import {
  AiDisabledError,
  AiInvalidOutputError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRequestTooLargeError,
  EmailAlreadyRegisteredError,
  InternalError,
  InvalidCredentialsError,
  JobNotFoundError,
  MethodNotAllowedError,
  PayloadTooLargeError,
  RateLimitedError,
  ReportFileMissingError,
  ReportNotFoundError,
  RouteNotFoundError,
  ScheduleNotFoundError,
  ServiceError,
  TaskNotFoundError,
  UnauthorizedError,
  ValidationFailedError,
  WorkflowNotFoundError,
  WorkflowRunNotFoundError,
} from '../../src/capabilities/service-runtime/errors/service-error';

const ERRORS: readonly [ServiceError, string][] = [
  [new ValidationFailedError([{ field: 'title', message: 'must not be blank' }]), 'validation_failed'],
  [new UnauthorizedError(), 'unauthorized'],
  [new InvalidCredentialsError(), 'invalid_credentials'],
  [new RouteNotFoundError(), 'route_not_found'],
  [new TaskNotFoundError(), 'task_not_found'],
  [new WorkflowNotFoundError(), 'workflow_not_found'],
  [new WorkflowRunNotFoundError(), 'workflow_run_not_found'],
  [new ReportNotFoundError(), 'report_not_found'],
  [new ReportFileMissingError(), 'report_file_missing'],
  [new JobNotFoundError(), 'job_not_found'],
  [new ScheduleNotFoundError(), 'schedule_not_found'],
  [new MethodNotAllowedError(), 'method_not_allowed'],
  [new EmailAlreadyRegisteredError(), 'email_already_registered'],
  [new PayloadTooLargeError(), 'payload_too_large'],
  [new AiInvalidOutputError(), 'ai_invalid_output'],
  [new AiRequestTooLargeError(), 'ai_request_too_large'],
  [new RateLimitedError(30), 'rate_limited'],
  [new InternalError(), 'internal_error'],
  [new AiProviderTimeoutError(), 'ai_provider_timeout'],
  [new AiProviderUnavailableError(), 'ai_provider_unavailable'],
  [new AiDisabledError(), 'ai_disabled'],
];

describe('the failures the service answers with', () => {
  it('names itself by its code', () => {
    for (const [failure, code] of ERRORS) {
      expect(failure.code).toBe(code);
    }
  });

  it('is a failure of the service', () => {
    for (const [failure] of ERRORS) {
      expect(failure).toBeInstanceOf(ServiceError);
      expect(failure).toBeInstanceOf(Error);
    }
  });

  it('keeps the reason of a refusal', () => {
    expect(new ValidationFailedError([{ field: 'title', message: 'must not be blank' }]).details).toEqual([
      { field: 'title', message: 'must not be blank' },
    ]);
  });

  it('keeps the wait a refused caller may try again after', () => {
    expect(new RateLimitedError(30).retryAfterSeconds).toBe(30);
  });
});
