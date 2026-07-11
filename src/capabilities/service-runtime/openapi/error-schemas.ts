import type { ApiResponseOptions, SchemaObject } from '@nestjs/swagger';
import { ERROR_CATALOGUE } from '../errors/error-catalogue';
import type { ErrorCode } from '../errors/error-catalogue';

export const errorEnvelopeSchema: SchemaObject = {
  type: 'object',
  required: ['statusCode', 'code', 'message', 'details', 'path', 'timestamp', 'requestId'],
  properties: {
    statusCode: { type: 'integer', example: 400 },
    code: { type: 'string', example: 'validation_failed' },
    message: { type: 'string', example: 'The request payload failed validation.' },
    details: {
      type: 'array',
      nullable: true,
      items: {
        type: 'object',
        required: ['field', 'message'],
        properties: {
          field: { type: 'string', example: 'title' },
          message: { type: 'string', example: 'must not be empty' },
        },
      },
    },
    path: { type: 'string', example: '/api/v1/tasks' },
    timestamp: { type: 'string', format: 'date-time' },
    requestId: { type: 'string' },
  },
};

export const PROTECTED_ERROR_CODES = ['unauthorized', 'validation_failed', 'rate_limited', 'internal_error'] as const;

export const PUBLIC_ERROR_CODES = ['validation_failed', 'payload_too_large', 'rate_limited', 'internal_error'] as const;

export const CREDENTIAL_ERROR_CODES = [
  'validation_failed',
  'payload_too_large',
  'invalid_credentials',
  'rate_limited',
  'internal_error',
] as const;

export function errorResponses(codes: readonly ErrorCode[]): ApiResponseOptions[] {
  const seen = new Set<number>();
  const responses: ApiResponseOptions[] = [];

  for (const code of codes) {
    const entry = ERROR_CATALOGUE[code];

    if (seen.has(entry.status)) {
      continue;
    }

    seen.add(entry.status);
    responses.push({ status: entry.status, description: entry.message, schema: errorEnvelopeSchema });
  }

  return responses;
}

export function responses(success: ApiResponseOptions, codes: readonly ErrorCode[]): ApiResponseOptions[] {
  return [success, ...errorResponses(codes)];
}
