import { QueryFailedError } from 'typeorm';
import { RegisterAccountHandler } from '../../src/capabilities/auth/accounts/registration.handler';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { normaliseEmailAddress } from '../../src/capabilities/auth/accounts/email-address';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { PasswordService } from '../../src/capabilities/auth/password/password.service';
import {
  EmailAlreadyRegisteredError,
  RateLimitedError,
} from '../../src/capabilities/service-runtime/errors/service-error';
import { AttemptLimiter } from '../../src/capabilities/auth/limits/attempt-limiter';

function aQueryFailure(driverError: Record<string, string>): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2)',
    [],
    Object.assign(new Error('the insert failed'), driverError),
  );
}

function aRepositoryThatFails(error: unknown): UserRepository {
  return {
    insert: jest.fn().mockRejectedValue(error),
  } as unknown as UserRepository;
}

describe('the address normalisation', () => {
  it('collapses the three forms of one address into one string', () => {
    expect(normaliseEmailAddress('ADA@Example.COM')).toBe('ada@example.com');
    expect(normaliseEmailAddress('  ada@example.com  ')).toBe('ada@example.com');
    expect(normaliseEmailAddress('ada@example.com')).toBe('ada@example.com');
  });
});

describe('the registration handler', () => {
  const passwords = new PasswordService();

  it('reports a violation on the address index as a duplicate account', async () => {
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(aQueryFailure({ code: '23505', constraint: 'users_email_lower_key' })),
      passwords,
      new AttemptLimiter(5, 900_000),
    );

    await expect(
      handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('propagates a violation on another constraint unchanged', async () => {
    const failure = aQueryFailure({ code: '23505', constraint: 'some_other_constraint' });
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(failure),
      passwords,
      new AttemptLimiter(5, 900_000),
    );

    await expect(handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password'))).rejects.toBe(
      failure,
    );
  });

  it('propagates a fault that is not a unique violation unchanged', async () => {
    const failure = aQueryFailure({ code: '08006', constraint: '' });
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(failure),
      passwords,
      new AttemptLimiter(5, 900_000),
    );

    await expect(handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password'))).rejects.toBe(
      failure,
    );
  });

  it('propagates a failure that is not a query failure unchanged', async () => {
    const failure = new Error('the database could not be reached');
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(failure),
      passwords,
      new AttemptLimiter(5, 900_000),
    );

    await expect(handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password'))).rejects.toBe(
      failure,
    );
  });

  it('counts a duplicate address as a failed attempt', async () => {
    const limiter = new AttemptLimiter(5, 900_000);
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(aQueryFailure({ code: '23505', constraint: 'users_email_lower_key' })),
      passwords,
      limiter,
    );

    await expect(
      handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

    expect(limiter.trackedAddresses()).toBe(1);
  });

  it('refuses the address once it has failed too many times', async () => {
    const limiter = new AttemptLimiter(2, 900_000);
    const handler = new RegisterAccountHandler(
      aRepositoryThatFails(aQueryFailure({ code: '23505', constraint: 'users_email_lower_key' })),
      passwords,
      limiter,
    );

    await expect(
      handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
    await expect(
      handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

    await expect(
      handler.execute(new RegisterAccountCommand('ada@example.com', 'a-long-enough-password')),
    ).rejects.toBeInstanceOf(RateLimitedError);
  });
});
