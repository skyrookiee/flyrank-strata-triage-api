import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { ZodError } from 'zod';
import { ERROR_CATALOGUE } from './error-catalogue';
import type { ErrorCode, ErrorDetail } from './error-catalogue';
import { buildEnvelopeForRequest } from './error-envelope';
import { RateLimitedError, ServiceError } from './service-error';
import { requestPath, resolveRequestIdentifier } from './request-identifier';
import type { RequestLike } from './request-identifier';
import { RouteCatalog } from '../route-catalog';
import { toDetails } from './validation.pipe';

interface ResponseLike {
  status(code: number): ResponseLike;
  json(body: unknown): void;
  setHeader?(name: string, value: string): void;
  headersSent?: boolean;
}

interface MappedFailure {
  readonly code: ErrorCode;
  readonly message: string;
  readonly details: readonly ErrorDetail[] | null;
  readonly retryAfterSeconds: number | undefined;
}

function frameworkStatus(exception: unknown): number | undefined {
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }
  if (typeof exception === 'object' && exception !== null) {
    const candidate = exception as { status?: unknown; statusCode?: unknown };
    if (typeof candidate.status === 'number') {
      return candidate.status;
    }
    if (typeof candidate.statusCode === 'number') {
      return candidate.statusCode;
    }
  }
  return undefined;
}

function fromCode(code: ErrorCode, details: readonly ErrorDetail[] | null = null): MappedFailure {
  return { code, message: ERROR_CATALOGUE[code].message, details, retryAfterSeconds: undefined };
}

export function mapException(exception: unknown, request: RequestLike, catalog: RouteCatalog): MappedFailure {
  if (exception instanceof ServiceError) {
    return {
      code: exception.code,
      message: exception.message,
      details: exception.details,
      retryAfterSeconds: exception instanceof RateLimitedError ? exception.retryAfterSeconds : undefined,
    };
  }

  if (exception instanceof ZodError) {
    return {
      code: 'validation_failed',
      message: ERROR_CATALOGUE.validation_failed.message,
      details: exception.issues.flatMap((issue) => toDetails(issue, 'body')),
      retryAfterSeconds: undefined,
    };
  }

  const status = frameworkStatus(exception);

  if (status === 400) {
    return {
      code: 'validation_failed',
      message: ERROR_CATALOGUE.validation_failed.message,
      details: [{ field: 'body', message: 'The request body could not be read.' }],
      retryAfterSeconds: undefined,
    };
  }

  switch (status) {
    case 401:
      return fromCode('unauthorized');
    case 404:
      return catalog.methodMismatch(requestPath(request), request.method ?? 'GET')
        ? fromCode('method_not_allowed')
        : fromCode('route_not_found');
    case 405:
      return fromCode('method_not_allowed');
    case 413:
      return fromCode('payload_too_large');
    default:
      return fromCode('internal_error');
  }
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(private readonly catalog: RouteCatalog) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestLike>();
    const response = http.getResponse<ResponseLike>();

    if (response.headersSent === true) {
      return;
    }

    const requestId = resolveRequestIdentifier(request);
    const failure = mapException(exception, request, this.catalog);
    const envelope = buildEnvelopeForRequest(failure.code, failure.message, failure.details, request);

    this.logger.error(
      {
        requestId,
        code: failure.code,
        path: envelope.path,
        stack: exception instanceof Error ? exception.stack : undefined,
      },
      'the request failed',
    );

    if (failure.retryAfterSeconds !== undefined) {
      response.setHeader?.('Retry-After', String(failure.retryAfterSeconds));
    }

    response.status(envelope.statusCode).json(envelope);
  }
}
