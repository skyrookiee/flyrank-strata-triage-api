import type { ArgumentMetadata } from '@nestjs/common';
import { z } from 'zod';
import {
  bodyValidation,
  paramsValidation,
  queryValidation,
} from '../../src/capabilities/service-runtime/errors/validation.pipe';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';

const bodyMetadata: ArgumentMetadata = { type: 'body', metatype: undefined, data: undefined };

const taskSchema = z
  .object({
    title: z.string().min(1, 'must not be blank'),
    priority: z.number().int().optional(),
  })
  .strict();

function detailsOf(payload: unknown, schema: z.ZodTypeAny = taskSchema): readonly ErrorDetail[] {
  try {
    const pipe = bodyValidation(schema);
    pipe.transform(payload, bodyMetadata);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return error.details ?? [];
    }
    throw error;
  }
  throw new Error('the payload was accepted but a rejection was expected');
}

describe('the validation pipe', () => {
  it('names a property the schema does not define', () => {
    const details = detailsOf({ title: 'A title', extra: true });

    expect(details).toHaveLength(1);
    expect(details[0]?.field).toBe('extra');
  });

  it('names the field whose value has the wrong type', () => {
    const details = detailsOf({ title: 42 });

    expect(details.map((detail) => detail.field)).toContain('title');
  });

  it('produces one entry per offending field rather than only the first', () => {
    const details = detailsOf({ title: '', priority: 'high', extra: true });

    expect(details).toHaveLength(3);
    expect(details.map((detail) => detail.field).sort()).toEqual(['extra', 'priority', 'title']);
    for (const detail of details) {
      expect(typeof detail.message).toBe('string');
      expect(detail.message.length).toBeGreaterThan(0);
    }
  });

  it('returns the parsed and coerced value rather than the raw input', () => {
    const pipe = bodyValidation(z.object({ count: z.coerce.number() }));

    expect(pipe.transform({ count: '7' }, bodyMetadata)).toEqual({ count: 7 });
  });

  it('names the whole object when the failure has no path', () => {
    const details = detailsOf(
      { title: 'A title' },
      z.object({ title: z.string() }).refine(() => false, 'failed'),
    );

    expect(details.map((detail) => detail.field)).toEqual(['body']);
  });

  it('names the query when the query form fails without a path', () => {
    const pipe = queryValidation(z.object({ page: z.number() }).refine(() => false, 'failed'));

    try {
      pipe.transform({ page: 1 }, bodyMetadata);
      throw new Error('the query was accepted but a rejection was expected');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationFailedError);
      expect((error as ValidationFailedError).details?.[0]?.field).toBe('query');
    }
  });

  it('names the parameters when the parameter form fails without a path', () => {
    const pipe = paramsValidation(z.object({ id: z.string() }).refine(() => false, 'failed'));

    try {
      pipe.transform({ id: 'x' }, bodyMetadata);
      throw new Error('the parameters were accepted but a rejection was expected');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationFailedError);
      expect((error as ValidationFailedError).details?.[0]?.field).toBe('params');
    }
  });

  it('joins a nested path with a dot', () => {
    const details = detailsOf({ owner: { id: 42 } }, z.object({ owner: z.object({ id: z.string() }) }));

    expect(details.map((detail) => detail.field)).toEqual(['owner.id']);
  });
});
