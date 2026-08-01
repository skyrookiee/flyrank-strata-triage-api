import { RefreshHandler } from '../../src/capabilities/auth/refresh/refresh.handler';
import { RefreshCommand } from '../../src/capabilities/auth/refresh/refresh.command';
import type { AccountIdentity } from '../../src/capabilities/auth/accounts/account-identity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import type { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import type { RefreshTokenRow, RefreshTokenService } from '../../src/capabilities/auth/tokens/refresh-token.service';
import { InvalidCredentialsError } from '../../src/capabilities/service-runtime/errors/service-error';

const IDENTITY: AccountIdentity = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
};

const ISSUED = { accessToken: 'a.signed.token', tokenType: 'Bearer' as const, expiresIn: 900 };

const LIVE: RefreshTokenRow = {
  id: '1f8a5c2e-0d3b-4a7f-9c11-6e2b8d4f0a55',
  ownerId: IDENTITY.id,
  tokenHash: 'a-hash',
  familyId: '2a8a5c2e-0d3b-4a7f-9c11-6e2b8d4f0a66',
  replacedBy: null,
  expiresAt: new Date('2099-11-06T09:12:03.118Z'),
  revokedAt: null,
  createdAt: new Date('2026-10-30T09:12:03.118Z'),
};

interface Stubs {
  refreshTokens: RefreshTokenService;
  accounts: UserRepository;
  tokens: TokenService;
  find: jest.Mock;
  rotate: jest.Mock;
  revokeFamily: jest.Mock;
  findIdentityById: jest.Mock;
  issue: jest.Mock;
}

function stubsFor(row: RefreshTokenRow | null, identity: AccountIdentity | null): Stubs {
  const find = jest.fn().mockResolvedValue(row);
  const rotate = jest.fn().mockResolvedValue({ token: 'a-new-refresh-token', expiresIn: 604_800 });
  const revokeFamily = jest.fn().mockResolvedValue(undefined);
  const findIdentityById = jest.fn().mockResolvedValue(identity);
  const issue = jest.fn().mockReturnValue(ISSUED);

  return {
    refreshTokens: { find, rotate, revokeFamily } as unknown as RefreshTokenService,
    accounts: { findIdentityById } as unknown as UserRepository,
    tokens: { issue } as unknown as TokenService,
    find,
    rotate,
    revokeFamily,
    findIdentityById,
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
  it('exchanges a live refresh token for a fresh access token and its replacement', async () => {
    const stubs = stubsFor(LIVE, IDENTITY);

    const issued = await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );

    expect(issued.accessToken).toBe(ISSUED.accessToken);
    expect(issued.refreshToken).toBe('a-new-refresh-token');
    expect(issued.refreshTokenExpiresIn).toBe(604_800);
    expect(stubs.rotate).toHaveBeenCalledWith(LIVE);
    expect(stubs.issue).toHaveBeenCalledWith({ id: IDENTITY.id, email: IDENTITY.email });
  });

  it('asks for the presented token whatever its state', async () => {
    const stubs = stubsFor(LIVE, IDENTITY);

    await new RefreshHandler(stubs.refreshTokens, stubs.accounts, stubs.tokens).execute(
      new RefreshCommand('a-refresh-token'),
    );

    expect(stubs.find).toHaveBeenCalledWith('a-refresh-token');
  });

  it('ends the family and refuses a token that was already spent', async () => {
    const stubs = stubsFor({ ...LIVE, revokedAt: new Date('2026-11-01T00:00:00.000Z') }, IDENTITY);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.revokeFamily).toHaveBeenCalledWith(LIVE.familyId);
    expect(stubs.rotate).not.toHaveBeenCalled();
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('ends the family when another request spent the token first', async () => {
    const stubs = stubsFor(LIVE, IDENTITY);
    stubs.rotate.mockResolvedValue(null);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.revokeFamily).toHaveBeenCalledWith(LIVE.familyId);
    expect(stubs.issue).not.toHaveBeenCalled();
  });

  it('refuses a token that has expired', async () => {
    const stubs = stubsFor({ ...LIVE, expiresAt: new Date('2020-01-01T00:00:00.000Z') }, IDENTITY);

    const failure = await failureOf(stubs);

    expect(failure).toBeInstanceOf(InvalidCredentialsError);
    expect(stubs.rotate).not.toHaveBeenCalled();
  });

  it('refuses a refresh token that was never issued', async () => {
    const stubs = stubsFor(null, IDENTITY);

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
    const unknown = await failureOf(stubsFor(null, IDENTITY));
    const noAccount = await failureOf(stubsFor(LIVE, null));
    const reused = await failureOf(stubsFor({ ...LIVE, revokedAt: new Date() }, IDENTITY));

    expect(unknown.constructor).toBe(noAccount.constructor);
    expect(unknown.constructor).toBe(reused.constructor);
    expect(unknown.message).toBe(noAccount.message);
    expect(unknown.message).toBe(reused.message);
  });
});
