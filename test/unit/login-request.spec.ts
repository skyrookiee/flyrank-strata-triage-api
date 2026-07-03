import type { ArgumentMetadata } from '@nestjs/common';
import { loginRequest } from '../../src/capabilities/auth/login/login-request';
import { bodyValidation } from '../../src/capabilities/service-runtime/errors/validation.pipe';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';

const bodyMetadata: ArgumentMetadata = { type: 'body', metatype: undefined, data: undefined };

function parse(payload: unknown): unknown {
  return bodyValidation(loginRequest).transform(payload, bodyMetadata);
}

function detailsOf(payload: unknown): readonly ErrorDetail[] {
  try {
    parse(payload);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return error.details ?? [];
    }
    throw error;
  }
  throw new Error('the payload was accepted but a rejection was expected');
}

describe('the login request', () => {
  it('accepts an address and a password', () => {
    expect(parse({ email: 'ada@example.com', password: 'a-long-enough-password' })).toEqual({
      email: 'ada@example.com',
      password: 'a-long-enough-password',
    });
  });

  it('accepts a password of one character, because a login must accept what was registered', () => {
    expect(() => parse({ email: 'ada@example.com', password: 'a' })).not.toThrow();
  });

  it('trims the address before it is handed on', () => {
    expect(parse({ email: '  ada@example.com  ', password: 'a-long-enough-password' })).toMatchObject({
      email: 'ada@example.com',
    });
  });

  it('rejects an address that is not an address and names the field', () => {
    expect(detailsOf({ email: 'not-an-address', password: 'a-long-enough-password' }).map((d) => d.field)).toContain(
      'email',
    );
  });

  it('rejects a request with no password and names the field', () => {
    expect(detailsOf({ email: 'ada@example.com' }).map((d) => d.field)).toContain('password');
  });

  it('rejects a property the request does not define and names it', () => {
    expect(
      detailsOf({ email: 'ada@example.com', password: 'a-long-enough-password', role: 'admin' }).map((d) => d.field),
    ).toContain('role');
  });

  it('rejects a password that is not a string', () => {
    expect(detailsOf({ email: 'ada@example.com', password: 42 }).map((d) => d.field)).toContain('password');
  });
});
