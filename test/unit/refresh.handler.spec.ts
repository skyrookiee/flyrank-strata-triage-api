import { RefreshHandler } from '../../src/capabilities/auth/refresh/refresh.handler';
import { RefreshCommand } from '../../src/capabilities/auth/refresh/refresh.command';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import type { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import type { RefreshTokenRow, RefreshTokenService } from '../../src/capabilities/auth/tokens/refresh-token.service';
import { InvalidCredentialsError } from '../../src/capabilities/service-runtime/errors/service-error';

const ACCOUNT: Account = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  passwordHash: 'scrypt$32768$8$3$c2FsdA==$a2V5',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
  updatedAt: new Date('2026-10-25T09:12:03.118Z'),
};

const ISSUED = { accessToken: 'a.signed.token', tokenType: 'Bearer' as const, expiresIn: 900 };

const LIVE: RefreshTokenRow = {
  id: '1f8a5c2e-0d3b-4a7f-9c11-6e2b8d4f0a55',
  ownerId: ACCOUNT.id,
  tokenHash: 'a-hash',
  expiresAt: new Date('2026-11-06T09:12:03.118Z'),
  revokedAt: null,
  createdAt: new Date('2026-10-30T09:12:03.118Z'),
};

interface Stubs {
  refreshTokens: RefreshTokenService;
  accounts: UserRepository;
  tokens: TokenService;
  findLive: jest.Mock;
  findById: jest.Mock;
  issue: jest.Mock;
}

function stubsFor(row: RefreshTokenRow | null, account: Account | null): Stubs {
  const findLive = jest.fn().mockResolvedValue(row);
  const findById = jest.fn().mockResolvedValue(account);
  const issue = jest.fn().mockReturnValue(ISSUED);

  return {
    refreshTokens: { findLive } as unknown as RefreshTokenService,
    accounts: { findById } as unknown as UserRepository,
    tokens: { issue } as unknown as TokenService,
    findLive,
    findById,
    issue,
  };
}

async function failureOf(stubs: Stubs): Promise<Error> {
  try {
    await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );
  } catch (error) {
    return error as Error;
  }
  throw new Error('the refresh succeeded but a rejection was expected');
}

describe('the refresh handler', () => {
  it('exchanges a live refresh token for a fresh access token', async () => {
    const stubs = stubsFor(LIVE, ACCOUNT);

    const issued = await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );

    expect(issued).toEqual(ISSUED);
    expect(stubs.issue).toHaveBeenCalledTimes(1);
    expect(stubs.issue).toHaveBeenCalledWith({ id: ACCOUNT.id, email: ACCOUNT.email });
  });

  it('asks for the live token by the token the caller presented', async () => {
    const stubs = stubsFor(LIVE, ACCOUNT);

    await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );

    expect(stubs.findLive).toHaveBeenCalledTimes(1);
    expect(stubs.findLive).toHaveBeenCalledWith('a-refresh-token');
  });

  it('reads the account back so that the fresh token carries its address', async () => {
    const stubs = stubsFor(LIVE, ACCOUNT);

    await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );

    expect(stubs.findById).toHaveBeenCalledWith(ACCOUNT.id);
  });

  it('refuses a refresh token that was never issued', async () => {
    const stubs = stubsFor(null, ACCOUNT);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect((failure as InvalidCredentialsError).code).toBe('invalid_credentials');
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('refuses a refresh token whose account is gone', async () => {
    const stubs = stubsFor(LIVE, null);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('raises the same error for every way of failing', async () => {
    const unknown = await failureOf(stubsFor(null, ACCOUNT));
    const noAccount = await failureOf(stubsFor(LIVE, null));

    expect(unknown.constructor).toBe(noAccount.constructor);
    expect(unknown.message).toBe(noAccount.message);
    expect((unknown as InvalidCredentialsError).code).toBe((noAccount as InvalidCredentialsError).code);
  });
});
