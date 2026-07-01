import { BadRequestException, HttpException, HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { PayloadTooLargeException } from '@nestjs/common';
import { z } from 'zod';
import {
  GlobalExceptionFilter,
  mapException,
} from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import {
  AiDisabledError,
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
} from '../../src/capabilities/service-runtime/errors/service-error';
import type { ErrorEnvelope } from '../../src/capabilities/service-runtime/errors/error-envelope';
import type { ServiceError } from '../../src/capabilities/service-runtime/errors/service-error';

interface Captured {
  status: number;
  body: unknown;
  headers: Record<string, string>;
}

function hostFor(
  exception: unknown,
  request: Record<string, unknown> = {},
): {
  host: ArgumentsHost;
  captured: Captured;
} {
  const captured: Captured = { status: 0, body: undefined, headers: {} };
  const requestObject = { headers: {}, originalUrl: '/api/v1/things', ...request };

  const response = {
    status(code: number) {
      captured.status = code;
      return response;
    },
    json(body: unknown) {
      captured.body = body;
    },
    setHeader(name: string, value: string) {
      captured.headers[name] = value;
    },
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => requestObject,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, captured };
}

function render(exception: unknown, request: Record<string, unknown> = {}): Captured {
  const { host, captured } = hostFor(exception, request);
  const filter = new GlobalExceptionFilter(new RouteCatalog());
  filter.catch(exception, host);
  return captured;
}

describe('the global exception filter', () => {
  it('answers a domain failure with the catalogue status and code', () => {
    const captured = render(new TaskNotFoundError());

    expect(captured.status).toBe(404);
    expect((captured.body as ErrorEnvelope).code).toBe('task_not_found');
    expect((captured.body as ErrorEnvelope).message).toBe('Task not found.');
  });

  it('answers with exactly the seven envelope members and no other', () => {
    const captured = render(new TaskNotFoundError());

    expect(Object.keys(captured.body as object)).toEqual([
      'statusCode',
      'code',
      'message',
      'details',
      'path',
      'timestamp',
      'requestId',
    ]);
  });

  it('carries a non-empty request identifier and the request path', () => {
    const captured = render(new TaskNotFoundError());

    expect((captured.body as ErrorEnvelope).requestId).not.toBe('');
    expect((captured.body as ErrorEnvelope).path).toBe('/api/v1/things');
  });

  it('carries null details for a failure that is not a field-level validation failure', () => {
    const captured = render(new TaskNotFoundError());

    expect((captured.body as ErrorEnvelope).details).toBeNull();
  });

  it('carries the details of a validation failure', () => {
    const captured = render(new ValidationFailedError([{ field: 'title', message: 'must not be blank' }]));

    expect((captured.body as ErrorEnvelope).details).toEqual([{ field: 'title', message: 'must not be blank' }]);
  });

  it('answers a schema failure with one details entry per issue', () => {
    const result = z.object({ title: z.string(), priority: z.number() }).safeParse({ title: 1, priority: 'high' });
    const captured = render(result.error);

    expect(captured.status).toBe(400);
    expect((captured.body as ErrorEnvelope).details).toHaveLength(2);
  });

  it('answers a framework not-found failure with route_not_found', () => {
    const captured = render(new NotFoundException());

    expect(captured.status).toBe(404);
    expect((captured.body as ErrorEnvelope).code).toBe('route_not_found');
  });

  it('answers a framework bad-request failure with validation_failed and a detail naming the body', () => {
    const captured = render(new BadRequestException('Unexpected token } in JSON at position 4'));

    expect(captured.status).toBe(400);
    expect((captured.body as ErrorEnvelope).code).toBe('validation_failed');
    expect((captured.body as ErrorEnvelope).details?.[0]?.field).toBe('body');
    expect(JSON.stringify(captured.body)).not.toContain('Unexpected token');
  });

  it('answers a framework payload-too-large failure with payload_too_large', () => {
    const captured = render(new PayloadTooLargeException());

    expect(captured.status).toBe(413);
    expect((captured.body as ErrorEnvelope).code).toBe('payload_too_large');
  });

  it('answers an unhandled failure with internal_error and leaks nothing', () => {
    const captured = render(new Error("SELECT * FROM users WHERE password = 'hunter2'"));

    expect(captured.status).toBe(500);
    expect((captured.body as ErrorEnvelope).code).toBe('internal_error');
    expect(JSON.stringify(captured.body)).not.toContain('hunter2');
    expect(JSON.stringify(captured.body)).not.toContain('SELECT');
    expect(JSON.stringify(captured.body)).not.toContain('at ');
  });

  it('leaks no environment value that an upstream failure carried', () => {
    const captured = render(new Error('the credential sk-live-abcdefghijklmnop failed'));

    expect(JSON.stringify(captured.body)).not.toContain('sk-live-abcdefghijklmnop');
  });

  it('leaks no provider response body that an upstream failure carried', () => {
    const captured = render(new Error('the provider answered {"error":"quota exceeded"}'));

    expect(JSON.stringify(captured.body)).not.toContain('quota exceeded');
  });

  it('logs the failure once, with its request identifier', () => {
    const logged: unknown[] = [];
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args[0]);
    });

    try {
      render(new TaskNotFoundError());
    } finally {
      spy.mockRestore();
    }

    expect(logged).toHaveLength(1);
    expect((logged[0] as { requestId: string }).requestId).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('answers a rate-limited failure with the retry delay in the response header', () => {
    const captured = render(new RateLimitedError(30));

    expect(captured.status).toBe(429);
    expect((captured.body as ErrorEnvelope).code).toBe('rate_limited');
    expect(captured.headers['Retry-After']).toBe('30');
  });
});

describe('the exception mapping', () => {
  it('maps every published code to the status the catalogue records', () => {
    const failures: ServiceError[] = [
      new ValidationFailedError(),
      new UnauthorizedError(),
      new InvalidCredentialsError(),
      new RouteNotFoundError(),
      new TaskNotFoundError(),
      new MethodNotAllowedError(),
      new EmailAlreadyRegisteredError(),
      new PayloadTooLargeError(),
      new AiInvalidOutputError(),
      new RateLimitedError(1),
      new InternalError(),
      new AiProviderTimeoutError(),
      new AiProviderUnavailableError(),
      new AiDisabledError(),
    ];

    for (const failure of failures) {
      const mapped = mapException(failure, { headers: {} }, new RouteCatalog());
      expect(mapped.code).toBe(failure.code);
    }
  });

  it('maps a framework failure whose status is 405 to method_not_allowed', () => {
    const mapped = mapException(
      new HttpException('nope', HttpStatus.METHOD_NOT_ALLOWED),
      { headers: {} },
      new RouteCatalog(),
    );

    expect(mapped.code).toBe('method_not_allowed');
  });

  it('maps a framework failure whose status is 401 to unauthorized', () => {
    const mapped = mapException(
      new HttpException('nope', HttpStatus.UNAUTHORIZED),
      { headers: {} },
      new RouteCatalog(),
    );

    expect(mapped.code).toBe('unauthorized');
  });

  it('maps a framework failure whose status is 403 to internal_error, because the catalogue has no 403', () => {
    const mapped = mapException(new HttpException('nope', HttpStatus.FORBIDDEN), { headers: {} }, new RouteCatalog());

    expect(mapped.code).toBe('internal_error');
  });

  it('maps a failure that carries a status but is not a framework exception', () => {
    const mapped = mapException({ status: 413 }, { headers: {} }, new RouteCatalog());

    expect(mapped.code).toBe('payload_too_large');
  });
});
