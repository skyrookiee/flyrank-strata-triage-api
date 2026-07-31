import { ERROR_CATALOGUE, ERROR_CODES } from '../../src/capabilities/service-runtime/errors/error-catalogue';

describe('the error catalogue', () => {
  it('holds exactly the twenty five published codes', () => {
    expect(ERROR_CODES).toHaveLength(25);
    expect([...ERROR_CODES].sort()).toEqual([
      'ai_disabled',
      'ai_invalid_input',
      'ai_invalid_output',
      'ai_provider_timeout',
      'ai_provider_unavailable',
      'ai_request_too_large',
      'email_already_registered',
      'internal_error',
      'invalid_credentials',
      'job_not_found',
      'mail_disabled',
      'method_not_allowed',
      'payload_too_large',
      'rate_limited',
      'report_file_missing',
      'report_not_found',
      'report_not_ready',
      'route_not_found',
      'schedule_already_exists',
      'schedule_not_found',
      'task_not_found',
      'unauthorized',
      'validation_failed',
      'workflow_not_found',
      'workflow_run_not_found',
    ]);
  });

  it('gives every code the published status', () => {
    expect(ERROR_CATALOGUE.validation_failed.status).toBe(400);
    expect(ERROR_CATALOGUE.unauthorized.status).toBe(401);
    expect(ERROR_CATALOGUE.invalid_credentials.status).toBe(401);
    expect(ERROR_CATALOGUE.route_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.task_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.workflow_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.workflow_run_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.report_file_missing.status).toBe(404);
    expect(ERROR_CATALOGUE.schedule_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.mail_disabled.status).toBe(503);
    expect(ERROR_CATALOGUE.job_not_found.status).toBe(404);
    expect(ERROR_CATALOGUE.method_not_allowed.status).toBe(405);
    expect(ERROR_CATALOGUE.email_already_registered.status).toBe(409);
    expect(ERROR_CATALOGUE.payload_too_large.status).toBe(413);
    expect(ERROR_CATALOGUE.ai_invalid_output.status).toBe(422);
    expect(ERROR_CATALOGUE.ai_invalid_input.status).toBe(422);
    expect(ERROR_CATALOGUE.schedule_already_exists.status).toBe(409);
    expect(ERROR_CATALOGUE.rate_limited.status).toBe(429);
    expect(ERROR_CATALOGUE.internal_error.status).toBe(500);
    expect(ERROR_CATALOGUE.ai_provider_timeout.status).toBe(504);
    expect(ERROR_CATALOGUE.ai_provider_unavailable.status).toBe(503);
    expect(ERROR_CATALOGUE.ai_disabled.status).toBe(503);
  });

  it('carries the exact published message for the four codes the contract fixes', () => {
    expect(ERROR_CATALOGUE.validation_failed.message).toBe('The request payload failed validation.');
    expect(ERROR_CATALOGUE.invalid_credentials.message).toBe('Invalid email or password.');
    expect(ERROR_CATALOGUE.email_already_registered.message).toBe('An account already exists for that email address.');
    expect(ERROR_CATALOGUE.task_not_found.message).toBe('Task not found.');
  });

  it('marks only the five recoverable codes as retryable', () => {
    const retryable = ERROR_CODES.filter((code) => ERROR_CATALOGUE[code].retryable);

    expect(retryable.sort()).toEqual([
      'ai_disabled',
      'ai_provider_timeout',
      'ai_provider_unavailable',
      'rate_limited',
      'report_not_ready',
    ]);
  });
});
