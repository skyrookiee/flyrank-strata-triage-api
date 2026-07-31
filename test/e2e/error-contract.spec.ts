import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { LoggerModule, Logger } from 'nestjs-pino';
import request from 'supertest';
import { GlobalExceptionFilter } from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import {
  AiDisabledError,
  AiInvalidInputError,
  AiInvalidOutputError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  EmailAlreadyRegisteredError,
  InternalError,
  InvalidCredentialsError,
  MethodNotAllowedError,
  PayloadTooLargeError,
  RateLimitedError,
  RouteNotFoundError,
  TaskNotFoundError,
  UnauthorizedError,
  ValidationFailedError,
  WorkflowNotFoundError,
  WorkflowRunNotFoundError,
  ReportNotFoundError,
  ReportNotReadyError,
  ReportFileMissingError,
  ScheduleAlreadyExistsError,
  ScheduleNotFoundError,
  MailDisabledError,
  JobNotFoundError,
  AiRequestTooLargeError,
} from '../../src/capabilities/service-runtime/errors/service-error';
import { ERROR_CATALOGUE } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import type { ErrorCode } from '../../src/capabilities/service-runtime/errors/error-catalogue';

const failures: Record<ErrorCode, () => Error> = {
  validation_failed: () => new ValidationFailedError([{ field: 'title', message: 'must not be blank' }]),
  unauthorized: () => new UnauthorizedError(),
  invalid_credentials: () => new InvalidCredentialsError(),
  route_not_found: () => new RouteNotFoundError(),
  task_not_found: () => new TaskNotFoundError(),
  workflow_not_found: () => new WorkflowNotFoundError(),
  workflow_run_not_found: () => new WorkflowRunNotFoundError(),
  report_not_found: () => new ReportNotFoundError(),
  report_not_ready: () => new ReportNotReadyError(),
  report_file_missing: () => new ReportFileMissingError(),
  schedule_not_found: () => new ScheduleNotFoundError(),
  mail_disabled: () => new MailDisabledError(),
  job_not_found: () => new JobNotFoundError(),
  method_not_allowed: () => new MethodNotAllowedError(),
  email_already_registered: () => new EmailAlreadyRegisteredError(),
  payload_too_large: () => new PayloadTooLargeError(),
  ai_invalid_output: () => new AiInvalidOutputError(),
  ai_invalid_input: () => new AiInvalidInputError(),
  schedule_already_exists: () => new ScheduleAlreadyExistsError(),
  ai_request_too_large: () => new AiRequestTooLargeError(),
  rate_limited: () => new RateLimitedError(30),
  internal_error: () => new InternalError(),
  ai_provider_timeout: () => new AiProviderTimeoutError(),
  ai_provider_unavailable: () => new AiProviderUnavailableError(),
  ai_disabled: () => new AiDisabledError(),
};

@Controller('failures')
class FailureController {
  @Get(':code')
  raise(@Param('code') code: string): never {
    const failure = failures[code as ErrorCode];
    if (failure === undefined) {
      throw new RouteNotFoundError();
    }
    throw failure();
  }

  @Post('echo')
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

describe('the error contract over HTTP', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: process.env['LOG_LEVEL'] ?? 'silent',
            autoLogging: { ignore: () => true },
          },
        }),
      ],
      controllers: [FailureController],
      providers: [RouteCatalog, { provide: APP_FILTER, useClass: GlobalExceptionFilter }],
    }).compile();
    app = testingModule.createNestApplication();
    await app.init();
    app.useLogger(app.get(Logger));
  });

  afterAll(async () => {
    await app.close();
  });

  for (const code of Object.keys(failures) as ErrorCode[]) {
    it(`answers ${code} with the status and the code the catalogue records`, async () => {
      const response = await request(app.getHttpServer()).get(`/failures/${code}`);

      expect(response.status).toBe(ERROR_CATALOGUE[code].status);
      expect(response.body.code).toBe(code);
      expect(Object.keys(response.body)).toEqual([
        'statusCode',
        'code',
        'message',
        'details',
        'path',
        'timestamp',
        'requestId',
      ]);
    });
  }

  it('answers a malformed body with validation_failed and a detail naming the body', async () => {
    const response = await request(app.getHttpServer())
      .post('/failures/echo')
      .set('Content-Type', 'application/json')
      .send('{not json');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('validation_failed');
    expect(response.body.details[0].field).toBe('body');
  });

  it('answers a path no route matches with route_not_found', async () => {
    const response = await request(app.getHttpServer()).get('/nothing-here');

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('route_not_found');
  });
});
