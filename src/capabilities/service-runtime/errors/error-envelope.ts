import { ERROR_CATALOGUE } from './error-catalogue';
import type { ErrorCode, ErrorDetail } from './error-catalogue';
import { requestPath, resolveRequestIdentifier } from './request-identifier';
import type { RequestLike } from './request-identifier';

export interface ErrorEnvelope {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly message: string;
  readonly details: readonly ErrorDetail[] | null;
  readonly path: string;
  readonly timestamp: string;
  readonly requestId: string;
}

export interface ErrorEnvelopeInput {
  readonly code: ErrorCode;
  readonly message?: string;
  readonly details?: readonly ErrorDetail[] | null;
  readonly path: string;
  readonly requestId: string;
  readonly timestamp?: Date;
}

export function buildErrorEnvelope(input: ErrorEnvelopeInput): ErrorEnvelope {
  return {
    statusCode: ERROR_CATALOGUE[input.code].status,
    code: input.code,
    message: input.message ?? ERROR_CATALOGUE[input.code].message,
    details: input.details ?? null,
    path: input.path,
    timestamp: (input.timestamp ?? new Date()).toISOString(),
    requestId: input.requestId,
  };
}

export function buildEnvelopeForRequest(
  code: ErrorCode,
  message: string | undefined,
  details: readonly ErrorDetail[] | null,
  request: RequestLike,
): ErrorEnvelope {
  return buildErrorEnvelope({
    code,
    ...(message === undefined ? {} : { message }),
    details,
    path: requestPath(request),
    requestId: resolveRequestIdentifier(request),
  });
}
