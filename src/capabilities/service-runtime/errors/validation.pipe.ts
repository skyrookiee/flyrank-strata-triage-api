import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ValidationFailedError } from './service-error';
import type { ErrorDetail } from './error-catalogue';

export type ValidationSource = 'body' | 'query' | 'params';

export class SchemaValidationPipe implements PipeTransform {
  constructor(
    private readonly schema: z.ZodTypeAny,
    private readonly source: ValidationSource,
  ) {}

  transform(value: unknown): unknown {
    const result = this.schema.safeParse(value);

    if (!result.success) {
      const details = result.error.issues.flatMap((issue) => toDetails(issue, this.source));
      throw new ValidationFailedError(details);
    }

    return result.data;
  }
}

export function toDetails(issue: z.ZodIssue, source: ValidationSource): ErrorDetail[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({ field: key, message: 'is not a recognised property' }));
  }

  const field = issue.path.length > 0 ? issue.path.join('.') : source;
  return [{ field, message: issue.message }];
}

export function bodyValidation(schema: z.ZodTypeAny): PipeTransform {
  return new SchemaValidationPipe(schema, 'body');
}

export function queryValidation(schema: z.ZodTypeAny): PipeTransform {
  return new SchemaValidationPipe(schema, 'query');
}

export function paramsValidation(schema: z.ZodTypeAny): PipeTransform {
  return new SchemaValidationPipe(schema, 'params');
}
