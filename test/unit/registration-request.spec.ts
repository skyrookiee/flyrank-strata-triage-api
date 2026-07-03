import type { ArgumentMetadata } from '@nestjs/common';
import { registrationRequest } from '../../src/capabilities/auth/accounts/registration-request';
import { bodyValidation } from '../../src/capabilities/service-runtime/errors/validation.pipe';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';

const bodyMetadata: ArgumentMetadata = { type: 'body', metatype: undefined, data: undefined };

function parse(payload: unknown): unknown {
  return bodyValidation(registrationRequest).transform(payload, bodyMetadata);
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

const VALID_PASSWORD = 'correct-horse-battery-staple';

describe('the registration request', () => {
  it('accepts an address and a password', () => {
    expect(parse({ email: 'ada@example.com', password: VALID_PASSWORD })).toEqual({
      email: 'ada@example.com',
      password: VALID_PASSWORD,
    });
  });

  it('trims the address before it is handed on', () => {
    const parsed = parse({ email: '  ada@example.com  ', password: VALID_PASSWORD });

    expect(parsed).toMatchObject({ email: 'ada@example.com' });
  });

  it('accepts an address of exactly 320 characters', () => {
    const email = `${'a'.repeat(308)}@example.com`;

    expect(email).toHaveLength(320);
    expect(() => parse({ email, password: VALID_PASSWORD })).not.toThrow();
  });

  it('accepts a password of exactly 12 characters', () => {
    expect(() => parse({ email: 'ada@example.com', password: 'a'.repeat(12) })).not.toThrow();
  });

  it('accepts a password of exactly 128 bytes', () => {
    expect(() => parse({ email: 'ada@example.com', password: 'a'.repeat(128) })).not.toThrow();
  });

  it('rejects a password of 11 characters and names the field', () => {
    const details = detailsOf({ email: 'ada@example.com', password: 'a'.repeat(11) });

    expect(details.map((detail) => detail.field)).toContain('password');
  });

  it('rejects a password of 129 bytes and names the field', () => {
    const details = detailsOf({ email: 'ada@example.com', password: 'a'.repeat(129) });

    expect(details.map((detail) => detail.field)).toContain('password');
  });

  it('measures the password in bytes rather than in characters', () => {
    const details = detailsOf({ email: 'ada@example.com', password: 'é'.repeat(65) });

    expect(details.map((detail) => detail.field)).toContain('password');
  });

  it('rejects an address that is not an address and names the field', () => {
    const details = detailsOf({ email: 'not-an-address', password: VALID_PASSWORD });

    expect(details.map((detail) => detail.field)).toContain('email');
  });

  it('rejects an address of 321 characters and names the field', () => {
    const details = detailsOf({ email: `${'a'.repeat(309)}@example.com`, password: VALID_PASSWORD });

    expect(details.map((detail) => detail.field)).toContain('email');
  });

  it('rejects a property the request does not define and names it', () => {
    const details = detailsOf({ email: 'ada@example.com', password: VALID_PASSWORD, role: 'admin' });

    expect(details.map((detail) => detail.field)).toContain('role');
  });

  it('rejects a request that is missing a property and names it', () => {
    const details = detailsOf({ email: 'ada@example.com' });

    expect(details.map((detail) => detail.field)).toContain('password');
  });

  it('names every offending field rather than only the first', () => {
    const details = detailsOf({ email: 'not-an-address', password: 'short' });

    expect(details.map((detail) => detail.field).sort()).toEqual(['email', 'password']);
  });

  it('rejects a password that is not a string', () => {
    const details = detailsOf({ email: 'ada@example.com', password: 123456789012 });

    expect(details.map((detail) => detail.field)).toContain('password');
  });
});
