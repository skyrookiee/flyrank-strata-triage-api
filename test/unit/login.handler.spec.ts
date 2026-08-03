import { LoginHandler } from '../../src/capabilities/auth/login/login.handler';
import { LoginCommand } from '../../src/capabilities/auth/login/login.command';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import type { PasswordService } from '../../src/capabilities/auth/password/password.service';
import type { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import type { RefreshTokenService } from '../../src/capabilities/auth/tokens/refresh-token.service';
import { InvalidCredentialsError, RateLimitedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { AttemptLimiter } from '../../src/capabilities/auth/limits/attempt-limiter';

const ACCOUNT: Account = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  passwordHash: 'scrypt$32768$8$3$c2FsdA==$a2V5',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
  updatedAt: new Date('2026-10-25T09:12:03.118Z'),
};

const ISSUED = { accessToken: 'a.signed.token', tokenType: 'Bearer' as const, expiresIn: 900 };
const REFRESHED = { token: 'a.refresh.token', expiresIn: 604_800 };
const SESSION = {
  ...ISSUED,
  refreshToken: REFRESHED.token,
  refreshTokenExpiresIn: REFRESHED.expiresIn,
};

interface Stubs {
  accounts: UserRepository;
  passwords: PasswordService;
  tokens: TokenService;
  refreshTokens: RefreshTokenService;
  limiter: AttemptLimiter;
  verify: jest.Mock;
  dummyVerify: jest.Mock;
  issue: jest.Mock;
  issueRefresh: jest.Mock;
}

function stubsFor(account: Account | null, verified: boolean): Stubs {
  const verify = jest.fn().mockResolvedValue(verified);
  const dummyVerify = jest.fn().mockResolvedValue(undefined);
  const issue = jest.fn().mockReturnValue(ISSUED);
  const issueRefresh = jest.fn().mockResolvedValue(REFRESHED);

  return {
    accounts: { findByEmailAddress: jest.fn().mockResolvedValue(account) } as unknown as UserRepository,
    passwords: { verify, dummyVerify } as unknown as PasswordService,
    tokens: { issue } as unknown as TokenService,
    refreshTokens: { issue: issueRefresh } as unknown as RefreshTokenService,
    limiter: new AttemptLimiter(5, 900_000),
    verify,
    dummyVerify,
    issue,
    issueRefresh,
  };
}

async function failureOf(stubs: Stubs): Promise<Error> {
  try {
    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens, stubs.refreshTokens, stubs.limiter).execute(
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

    const issued = await new LoginHandler(
      stubs.accounts,
      stubs.passwords,
      stubs.tokens,
      stubs.refreshTokens,
      stubs.limiter,
    ).execute(new LoginCommand('ada@example.com', 'a-long-enough-password'));

    expect(issued).toEqual(SESSION);
    expect(stubs.issue).toHaveBeenCalledTimes(1);
    expect(stubs.issue).toHaveBeenCalledWith({ id: ACCOUNT.id, email: ACCOUNT.email });
  });

  it('answers with a refresh token beside the access token', async () => {
    const stubs = stubsFor(ACCOUNT, true);

    const issued = await new LoginHandler(
      stubs.accounts,
      stubs.passwords,
      stubs.tokens,
      stubs.refreshTokens,
      stubs.limiter,
    ).execute(new LoginCommand('ada@example.com', 'a-long-enough-password'));

    expect(stubs.issueRefresh).toHaveBeenCalledTimes(1);
    expect(stubs.issueRefresh).toHaveBeenCalledWith(ACCOUNT.id);
    expect(issued.refreshToken).toBe(REFRESHED.token);
    expect(issued.refreshToken).not.toBe(issued.accessToken);
    expect(issued.refreshTokenExpiresIn).toBe(REFRESHED.expiresIn);
  });

  it('verifies the credential exactly once when the credential is correct', async () => {
    const stubs = stubsFor(ACCOUNT, true);

    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens, stubs.refreshTokens, stubs.limiter).execute(
      new LoginCommand('ada@example.com', 'a-long-enough-password'),
    );

    expect(stubs.verify).toHaveBeenCalledTimes(1);
    expect(stubs.dummyVerify).not.toHaveBeenCalled();
  });

  it('looks the account up by the normalised address', async () => {
    const stubs = stubsFor(ACCOUNT, true);
    const accounts = stubs.accounts as unknown as { findByEmailAddress: jest.Mock };

    await new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens, stubs.refreshTokens, stubs.limiter).execute(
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

  it('counts a wrong password as a failed attempt', async () => {
    const stubs = stubsFor(ACCOUNT, false);

    await failureOf(stubs);

    expect(stubs.limiter.trackedAddresses()).toBe(1);
  });

  it('counts an unknown address as a failed attempt in the same way', async () => {
    const stubs = stubsFor(null, false);

    await failureOf(stubs);

    expect(stubs.limiter.trackedAddresses()).toBe(1);
  });

  it('refuses the address once it has failed too many times, before the credential is checked', async () => {
    const stubs = stubsFor(ACCOUNT, false);

    for (let index = 0; index < 5; index += 1) {
      await failureOf(stubs);
    }

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(RateLimitedError);
    expect(stubs.verify).toHaveBeenCalledTimes(5);
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('forgets the failures of an address that succeeded', async () => {
    const stubs = stubsFor(ACCOUNT, true);

    for (let index = 0; index < 4; index += 1) {
      stubs.limiter.recordFailure('ada@example.com', Date.now());
    }

    const issued = await new LoginHandler(
      stubs.accounts,
      stubs.passwords,
      stubs.tokens,
      stubs.refreshTokens,
      stubs.limiter,
    ).execute(new LoginCommand('ada@example.com', 'a-long-enough-password'));

    expect(issued).toEqual(SESSION);
    expect(stubs.limiter.trackedAddresses()).toBe(0);
  });

  it('counts the addresses separately from one another', async () => {
    const stubs = stubsFor(ACCOUNT, false);

    for (let index = 0; index < 5; index += 1) {
      await failureOf(stubs);
    }

    expect(stubs.limiter.check('grace@example.com', Date.now()).allowed).toBe(true);
  });

  it('refuses a registered and an unregistered address in exactly the same way', async () => {
    const registered = stubsFor(ACCOUNT, false);
    const unregistered = stubsFor(null, false);

    for (let index = 0; index < 5; index += 1) {
      await failureOf(registered);
      await failureOf(unregistered);
    }

    const known = await failureOf(registered);
    const unknown = await failureOf(unregistered);

    expect(known).toBeInstanceOf(RateLimitedError);
    expect(unknown).toBeInstanceOf(RateLimitedError);
    expect(known.message).toBe(unknown.message);
    expect((known as RateLimitedError).code).toBe((unknown as RateLimitedError).code);
  });

  it('refuses a third address from an IP that has already failed twice', async () => {
    const stubs = stubsFor(null, true);
    stubs.limiter = new AttemptLimiter(5, 900_000, 2);
    const handler = new LoginHandler(stubs.accounts, stubs.passwords, stubs.tokens, stubs.refreshTokens, stubs.limiter);

    for (const email of ['one@example.com', 'two@example.com']) {
      await expect(handler.execute(new LoginCommand(email, 'wrong-password', '10.0.0.1'))).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
    }

    await expect(
      handler.execute(new LoginCommand('three@example.com', 'wrong-password', '10.0.0.1')),
    ).rejects.toBeInstanceOf(RateLimitedError);
  });
});
