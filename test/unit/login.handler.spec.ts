import { LoginHandler } from '../../src/capabilities/auth/login/login.handler';
import { LoginCommand } from '../../src/capabilities/auth/login/login.command';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import type { PasswordService } from '../../src/capabilities/auth/password/password.service';
import type { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { InvalidCredentialsError } from '../../src/capabilities/service-runtime/errors/service-error';

const ACCOUNT: Account = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  passwordHash: 'scrypt$32768$8$3$c2FsdA==$a2V5',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
  updatedAt: new Date('2026-10-25T09:12:03.118Z'),
};

const ISSUED = { accessToken: 'a.signed.token', tokenType: 'Bearer' as const, expiresIn: 900 };

interface Stubs {
  accounts: UserRepository;
  passwords: PasswordService;
  tokens: TokenService;
  verify: jest.Mock;
  dummyVerify: jest.Mock;
  issue: jest.Mock;
}

function stubsFor(account: Account | null, verified: boolean): Stubs {
  const verify = jest.fn().mockResolvedValue(verified);
  const dummyVerify = jest.fn().mockResolvedValue(undefined);
  const issue = jest.fn().mockReturnValue(ISSUED);

  return {
    accounts: { findByEmailAddress: jest.fn().mockResolvedValue(account) } as unknown as UserRepository,
    passwords: { verify, dummyVerify } as unknown as PasswordService,
    tokens: { issue } as unknown as TokenService,
    verify,
    dummyVerify,
    issue,
  };
}

async function failureOf(stubs: Stubs): Promise<Error> {
  try {
    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens).execute(
      new LoginCommand('ada@example.com', 'a-long-enough-password'),
    );
  } catch (error) {
    return error as Error;
  }
  throw new Error('the login succeeded but a rejection was expected');
}

describe('the login handler', () => {
  it('issues the token when the credential is correct', async () => {
    const stubs = stubsFor(ACCOUNT, true);

    const issued = await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens).execute(
      new LoginCommand('ada@example.com', 'a-long-enough-password'),
    );

    expect(issued).toEqual(ISSUED);
    expect(stubs.issue).toHaveBeenCalledTimes(1);
    expect(stubs.issue).toHaveBeenCalledWith({ id: ACCOUNT.id, email: ACCOUNT.email });
  });

  it('verifies the credential exactly once when the credential is correct', async () => {
    const stubs = stubsFor(ACCOUNT, true);

    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens).execute(
      new LoginCommand('ada@example.com', 'a-long-enough-password'),
    );

    expect(stubs.verify).toHaveBeenCalledTimes(1);
    expect(stubs.dummyVerify).not.toHaveBeenCalled();
  });

  it('looks the account up by the normalised address', async () => {
    const stubs = stubsFor(ACCOUNT, true);
    const accounts = stubs.accounts as unknown as { findByEmailAddress: jest.Mock };

    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens).execute(
      new LoginCommand('  ADA@Example.COM  ', 'a-long-enough-password'),
    );

    expect(accounts.findByEmailAddress).toHaveBeenCalledWith('ada@example.com');
  });

  it('refuses a wrong password without performing the dummy derivation', async () => {
    const stubs = stubsFor(ACCOUNT, false);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.verify).toHaveBeenCalledTimes(1);
    expect(stubs.dummyVerify).not.toHaveBeenCalled();
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('refuses an unknown address after performing the dummy derivation exactly once', async () => {
    const stubs = stubsFor(null, false);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.dummyVerify).toHaveBeenCalledTimes(1);
    expect(stubs.verify).not.toHaveBeenCalled();
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('performs one derivation on each of the two failure paths', async () => {
    const wrongPassword = stubsFor(ACCOUNT, false);
    const unknownAddress = stubsFor(null, false);

    await failureOf(wrongPassword);
    await failureOf(unknownAddress);

    expect(wrongPassword.verify.mock.calls.length + wrongPassword.dummyVerify.mock.calls.length).toBe(1);
    expect(unknownAddress.verify.mock.calls.length + unknownAddress.dummyVerify.mock.calls.length).toBe(1);
  });

  it('raises the same error on both failure paths', async () => {
    const wrongPassword = await failureOf(stubsFor(ACCOUNT, false));
    const unknownAddress = await failureOf(stubsFor(null, false));

    expect(wrongPassword.constructor).toBe(unknownAddress.constructor);
    expect((wrongPassword as InvalidCredentialsError).code).toBe('invalid_credentials');
    expect((wrongPassword as InvalidCredentialsError).message).toBe('Invalid email or password.');
    expect(wrongPassword.message).toBe(unknownAddress.message);
  });
});
